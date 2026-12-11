// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { createHash } from 'node:crypto'
import type { ChartAppearance } from './domain'
import { deduplicateAppearances, normalizeRecord } from './normalize'
import {
  communityChartSchema,
  communityChartsSchema,
  communityValidDatesSchema,
  rawChartRecordSchema,
} from './schema'

export type SourceSnapshot<T> = {
  source: string
  retrievedAt: string
  records: T[]
  sourceUrl: string
  contentHash: string
}

export interface ChartSource {
  readonly name: string
  fetchSnapshot(): Promise<SourceSnapshot<ChartAppearance>>
}

export type SourceResponseMetadata = {
  url: string
  status: number
  bytes: number
  sha256: string
  etag: string | null
  lastModified: string | null
}

export type SourceHealthReport = {
  source: string
  checkedAt: string
  sourceUrls: {
    validDates: string
    recent: string
  }
  ok: boolean
  validDateCount: number
  latestValidDate: string | null
  recentChartDate: string | null
  recentRecordCount: number
  expectedRecordCount: 100
  freshness: {
    maxAgeDays: number
    maxFutureDays: number
    ageDays: number | null
    fresh: boolean
  }
  responses: SourceResponseMetadata[]
  errors: string[]
}

export type CommunityHistorySnapshot = SourceSnapshot<ChartAppearance> & {
  validDateCount: number
  chartCount: number
  selectedChartCount: number
  excludedFutureDateCount: number
  incompleteChartDates: string[]
  responses: SourceResponseMetadata[]
}

type CachedJsonResponse = {
  body: string
  etag?: string
  lastModified?: string
}

export type CommunitySourceOptions = {
  baseUrl?: string
  fetcher?: typeof fetch
  cache?: Map<string, CachedJsonResponse>
  now?: () => Date
  sleep?: (milliseconds: number) => Promise<void>
  maxRetries?: number
  retryDelayMs?: number
  maxAgeDays?: number
  maxFutureDays?: number
}

type SourceLoadContext = {
  validDateCount: number
  latestValidDate: string | null
  recentChartDate: string | null
  recentRecordCount: number
  ageDays: number | null
}

type LoadedCommunitySource = {
  records: ChartAppearance[]
  recent: SourceResponseMetadata
}

const COMMUNITY_SOURCE_NAME = 'billboard-community'
const DEFAULT_BASE_URL = 'https://raw.githubusercontent.com/mhollingshead/billboard-hot-100/main'
const DAY_MILLISECONDS = 24 * 60 * 60 * 1000
const RETRYABLE_STATUS_CODES = new Set([408, 425, 429, 500, 502, 503, 504])

const defaultSleep = (milliseconds: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, milliseconds))

/**
 * Reads the documented community JSON source and fails closed on stale,
 * incomplete, malformed, or semantically invalid chart data.
 */
export class CommunityJsonSource implements ChartSource {
  readonly name = COMMUNITY_SOURCE_NAME

  private readonly validDatesUrl: string
  private readonly recentUrl: string
  private readonly allUrl: string
  private readonly fetcher: typeof fetch
  private readonly cache: Map<string, CachedJsonResponse>
  private readonly now: () => Date
  private readonly sleep: (milliseconds: number) => Promise<void>
  private readonly maxRetries: number
  private readonly retryDelayMs: number
  private readonly maxAgeDays: number
  private readonly maxFutureDays: number

  constructor(options: CommunitySourceOptions = {}) {
    const baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '')
    this.validDatesUrl = `${baseUrl}/valid_dates.json`
    this.recentUrl = `${baseUrl}/recent.json`
    this.allUrl = `${baseUrl}/all.json`
    this.fetcher = options.fetcher ?? fetch
    this.cache = options.cache ?? new Map()
    this.now = options.now ?? (() => new Date())
    this.sleep = options.sleep ?? defaultSleep
    this.maxRetries = options.maxRetries ?? 3
    this.retryDelayMs = options.retryDelayMs ?? 250
    this.maxAgeDays = options.maxAgeDays ?? 14
    this.maxFutureDays = options.maxFutureDays ?? 7

    if (!Number.isInteger(this.maxRetries) || this.maxRetries < 0) {
      throw new Error('Community source maxRetries must be a non-negative integer')
    }
    if (!Number.isFinite(this.retryDelayMs) || this.retryDelayMs < 0) {
      throw new Error('Community source retryDelayMs must be non-negative')
    }
    if (!Number.isFinite(this.maxAgeDays) || this.maxAgeDays < 0) {
      throw new Error('Community source maxAgeDays must be non-negative')
    }
    if (!Number.isFinite(this.maxFutureDays) || this.maxFutureDays < 0) {
      throw new Error('Community source maxFutureDays must be non-negative')
    }
  }

  async fetchSnapshot(): Promise<SourceSnapshot<ChartAppearance>> {
    const context = emptySourceLoadContext()
    const responses: SourceResponseMetadata[] = []
    const loaded = await this.loadValidated(context, responses)
    return {
      source: this.name,
      retrievedAt: this.now().toISOString(),
      records: loaded.records,
      sourceUrl: this.recentUrl,
      contentHash: loaded.recent.sha256,
    }
  }

  async fetchHistory(
    throughDate = this.now().toISOString().slice(0, 10),
  ): Promise<CommunityHistorySnapshot> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(throughDate)) {
      throw new Error(`Community history cutoff must be an ISO date: ${throughDate}`)
    }

    const validDatesResource = await this.fetchJson(this.validDatesUrl)
    const validDates = parseValidDates(validDatesResource.body)
    validateValidDates(validDates)

    const allResource = await this.fetchJson(this.allUrl)
    const charts = parseCommunityCharts(allResource.body)
    const incompleteChartDates = validateCommunityHistory(charts, validDates)

    const selectedCharts = charts.filter((chart) => chart.date <= throughDate)
    if (selectedCharts.length === 0) {
      throw new Error(`Community history has no charts on or before ${throughDate}`)
    }

    const weekly = selectedCharts.flatMap((chart) => communityChartRecords(chart, 'weekly-hot-100'))
    const annual = buildAnnualSnapshots(weekly)
    return {
      source: this.name,
      retrievedAt: this.now().toISOString(),
      records: deduplicateAppearances([...weekly, ...annual]),
      sourceUrl: this.allUrl,
      contentHash: allResource.metadata.sha256,
      validDateCount: validDates.length,
      chartCount: charts.length,
      selectedChartCount: selectedCharts.length,
      excludedFutureDateCount: charts.length - selectedCharts.length,
      incompleteChartDates,
      responses: [validDatesResource.metadata, allResource.metadata],
    }
  }

  /**
   * Performs the source-health gate without publishing or mutating dataset
   * assets. The JSON result is suitable for CI logs and scheduled checks.
   */
  async checkHealth(): Promise<SourceHealthReport> {
    const checkedAt = this.now().toISOString()
    const context = emptySourceLoadContext()
    const responses: SourceResponseMetadata[] = []

    try {
      await this.loadValidated(context, responses)
      return this.healthReport(checkedAt, context, responses, true, [])
    } catch (error) {
      return this.healthReport(checkedAt, context, responses, false, [errorMessage(error)])
    }
  }

  private async loadValidated(
    context: SourceLoadContext,
    responses: SourceResponseMetadata[],
  ): Promise<LoadedCommunitySource> {
    const validDatesResource = await this.fetchJson(this.validDatesUrl)
    responses.push(validDatesResource.metadata)
    const validDates = parseValidDates(validDatesResource.body)
    validateValidDates(validDates)

    context.validDateCount = validDates.length
    context.latestValidDate = validDates.at(-1) ?? null

    const recentResource = await this.fetchJson(this.recentUrl)
    responses.push(recentResource.metadata)
    const chart = parseCommunityChart(recentResource.body)
    validateCommunityChart(chart)
    context.recentChartDate = chart.date
    context.recentRecordCount = chart.data.length

    if (chart.date !== context.latestValidDate) {
      throw new Error(
        `Community source date mismatch: recent chart is ${chart.date}, ` +
          `latest valid date is ${context.latestValidDate}`,
      )
    }

    const ageDays = sourceAgeDays(chart.date, this.now())
    context.ageDays = ageDays
    if (ageDays < -this.maxFutureDays || ageDays > this.maxAgeDays) {
      throw new Error(
        `Community source freshness check failed: latest chart ${chart.date} is ` +
          `${formatAge(ageDays)} days from the check time (allowed range ` +
          `-${this.maxFutureDays} to ${this.maxAgeDays} days)`,
      )
    }

    const records = communityChartRecords(chart, 'weekly-hot-100')

    return {
      records: deduplicateAppearances(records),
      recent: recentResource.metadata,
    }
  }

  private async fetchJson(
    url: string,
  ): Promise<{ body: string; metadata: SourceResponseMetadata }> {
    let lastError: unknown

    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      const cached = this.cache.get(url)
      const headers: Record<string, string> = { accept: 'application/json' }
      if (cached?.etag) headers['if-none-match'] = cached.etag
      if (cached?.lastModified) headers['if-modified-since'] = cached.lastModified

      let response: Response
      try {
        response = await this.fetcher(url, { headers })
      } catch (error) {
        lastError = error
        if (attempt === this.maxRetries) break
        await this.sleep(this.retryDelay(attempt))
        continue
      }

      if (response.status === 304) {
        if (!cached) throw new Error(`Community source returned 304 without a cached body: ${url}`)
        return {
          body: cached.body,
          metadata: responseMetadata(url, response.status, cached.body, cached),
        }
      }

      if (!response.ok) {
        const error = new Error(`Community source request failed: ${response.status} ${url}`)
        if (!RETRYABLE_STATUS_CODES.has(response.status) || attempt === this.maxRetries) {
          throw error
        }
        await this.sleep(retryAfterMs(response) ?? this.retryDelay(attempt))
        continue
      }

      try {
        const body = await response.text()
        const cacheEntry: CachedJsonResponse = {
          body,
          etag: response.headers.get('etag') ?? undefined,
          lastModified: response.headers.get('last-modified') ?? undefined,
        }
        this.cache.set(url, cacheEntry)
        return {
          body,
          metadata: responseMetadata(url, response.status, body, cacheEntry),
        }
      } catch (error) {
        lastError = error
        if (attempt === this.maxRetries) break
        await this.sleep(this.retryDelay(attempt))
      }
    }

    throw new Error(
      `Failed to fetch community source resource after ${this.maxRetries + 1} attempts: ` +
        `${errorMessage(lastError)}`,
    )
  }

  private retryDelay(attempt: number): number {
    return this.retryDelayMs * 2 ** attempt
  }

  private healthReport(
    checkedAt: string,
    context: SourceLoadContext,
    responses: SourceResponseMetadata[],
    ok: boolean,
    errors: string[],
  ): SourceHealthReport {
    return {
      source: this.name,
      checkedAt,
      sourceUrls: { validDates: this.validDatesUrl, recent: this.recentUrl },
      ok,
      validDateCount: context.validDateCount,
      latestValidDate: context.latestValidDate,
      recentChartDate: context.recentChartDate,
      recentRecordCount: context.recentRecordCount,
      expectedRecordCount: 100,
      freshness: {
        maxAgeDays: this.maxAgeDays,
        maxFutureDays: this.maxFutureDays,
        ageDays: context.ageDays,
        fresh:
          ok &&
          context.ageDays !== null &&
          context.ageDays >= -this.maxFutureDays &&
          context.ageDays <= this.maxAgeDays,
      },
      responses,
      errors,
    }
  }
}

/**
 * Contract for the first live adapter. Billboard access is intentionally
 * injected rather than hard-coded so terms, endpoints, credentials, and
 * parser changes remain an explicit deployment decision.
 */
export class BillboardSource implements ChartSource {
  readonly name = 'billboard'

  constructor(
    private readonly endpoint: string,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  async fetchSnapshot(): Promise<SourceSnapshot<ChartAppearance>> {
    const response = await this.fetcher(this.endpoint, { headers: { accept: 'application/json' } })
    if (!response.ok) throw new Error(`Billboard source failed: ${response.status}`)
    const body = await response.text()
    const payload = JSON.parse(body) as { records?: unknown[] }
    if (!Array.isArray(payload.records))
      throw new Error('Billboard source returned no records array')
    const records = payload.records.map((record) => {
      const parsed = rawChartRecordSchema.parse(record)
      if (parsed.source !== this.name) {
        throw new Error(`Billboard source record has unexpected source: ${parsed.source}`)
      }
      return normalizeRecord(parsed)
    })
    return {
      source: this.name,
      retrievedAt: new Date().toISOString(),
      records: deduplicateAppearances(records),
      sourceUrl: this.endpoint,
      contentHash: createHash('sha256').update(body).digest('hex'),
    }
  }
}

function parseValidDates(body: string): string[] {
  try {
    return communityValidDatesSchema.parse(JSON.parse(body))
  } catch (error) {
    throw new Error(`Community valid_dates.json failed schema validation: ${errorMessage(error)}`)
  }
}

function parseCommunityChart(body: string) {
  try {
    return communityChartSchema.parse(JSON.parse(body))
  } catch (error) {
    throw new Error(`Community chart failed schema validation: ${errorMessage(error)}`)
  }
}

function parseCommunityCharts(body: string) {
  try {
    return communityChartsSchema.parse(JSON.parse(body))
  } catch (error) {
    throw new Error(`Community all.json failed schema validation: ${errorMessage(error)}`)
  }
}

function validateValidDates(dates: readonly string[]): void {
  for (let index = 1; index < dates.length; index += 1) {
    if (dates[index]! <= dates[index - 1]!) {
      throw new Error(`Community valid_dates.json must be strictly increasing at index ${index}`)
    }
  }
}

function validateCommunityChart(
  chart: ReturnType<typeof communityChartSchema.parse>,
  allowHistoricalShortChart = false,
): void {
  const ranks = chart.data.map((song) => song.this_week)
  const duplicateRanks = ranks.filter((rank, index) => ranks.indexOf(rank) !== index)
  if (duplicateRanks.length > 0) {
    throw new Error(
      `Community chart ${chart.date} contains duplicate ranks: ${duplicateRanks.join(', ')}`,
    )
  }

  const shortHistoricalChart = allowHistoricalShortChart && chart.data.length === 99
  if (chart.data.length !== 100 && !shortHistoricalChart) {
    throw new Error(
      `Community chart ${chart.date} must contain exactly 100 records (received ${chart.data.length})`,
    )
  }

  const missingRanks = Array.from({ length: 100 }, (_, index) => index + 1).filter(
    (rank) => !ranks.includes(rank),
  )
  const missingTailOnly = missingRanks.every((rank) => rank > chart.data.length)
  if (missingRanks.length > 0 && !(shortHistoricalChart && missingTailOnly)) {
    throw new Error(
      `Community chart ${chart.date} ranks must cover 1 through 100; missing ${missingRanks.join(', ')}`,
    )
  }
}

function validateCommunityHistory(
  charts: ReturnType<typeof communityChartsSchema.parse>,
  validDates: readonly string[],
): string[] {
  if (charts.length !== validDates.length) {
    throw new Error(
      `Community all.json chart count must match valid_dates.json ` +
        `(${charts.length} vs ${validDates.length})`,
    )
  }

  const validDateSet = new Set(validDates)
  const seenDates = new Set<string>()
  const incompleteChartDates: string[] = []
  for (const chart of charts) {
    if (!validDateSet.has(chart.date)) {
      throw new Error(`Community all.json contains an unexpected chart date: ${chart.date}`)
    }
    if (seenDates.has(chart.date)) {
      throw new Error(`Community all.json contains a duplicate chart date: ${chart.date}`)
    }
    seenDates.add(chart.date)
    validateCommunityChart(chart, true)
    if (chart.data.length < 100) incompleteChartDates.push(chart.date)
  }

  if (seenDates.size !== validDateSet.size) {
    throw new Error('Community all.json is missing one or more valid chart dates')
  }
  return incompleteChartDates
}

function communityChartRecords(
  chart: ReturnType<typeof communityChartSchema.parse>,
  chartType: 'weekly-hot-100' | 'annual-snapshot',
): ChartAppearance[] {
  return chart.data.map((song) =>
    normalizeRecord({
      source: COMMUNITY_SOURCE_NAME,
      chartType,
      chartDate: chart.date,
      year: Number(chart.date.slice(0, 4)),
      rank: song.this_week,
      weeksOnChart: song.weeks_on_chart,
      title: song.song,
      artist: song.artist,
      genre: 'unknown',
    }),
  )
}

/**
 * Derives the `annual-snapshot` basis: one row per song per year, carrying the
 * song's best rank that year. A year's final weekly chart would drop songs that
 * peaked earlier and left the chart, so it is not used as the annual basis. The
 * source publishes no official Billboard year-end chart, and this basis must
 * never be labelled or described as one.
 */
export function buildAnnualSnapshots(weekly: readonly ChartAppearance[]): ChartAppearance[] {
  const bestBySongYear = new Map<string, ChartAppearance>()
  for (const row of weekly) {
    const key = `${row.year}:${row.songId}`
    const existing = bestBySongYear.get(key)
    if (!existing || row.rank < existing.rank) bestBySongYear.set(key, row)
  }

  return [...bestBySongYear.values()].map((row) => ({
    ...row,
    chartType: 'annual-snapshot' as const,
  }))
}

function sourceAgeDays(chartDate: string, now: Date): number {
  const nowMilliseconds = now.getTime()
  if (!Number.isFinite(nowMilliseconds)) throw new Error('Community source check time is invalid')
  const chartMilliseconds = Date.parse(`${chartDate}T00:00:00Z`)
  return Math.round(((nowMilliseconds - chartMilliseconds) / DAY_MILLISECONDS) * 100) / 100
}

function formatAge(ageDays: number): string {
  return ageDays < 0 ? `${Math.abs(ageDays)} in the future` : `${ageDays}`
}

function responseMetadata(
  url: string,
  status: number,
  body: string,
  headers: Pick<CachedJsonResponse, 'etag' | 'lastModified'>,
): SourceResponseMetadata {
  return {
    url,
    status,
    bytes: Buffer.byteLength(body, 'utf8'),
    sha256: createHash('sha256').update(body).digest('hex'),
    etag: headers.etag ?? null,
    lastModified: headers.lastModified ?? null,
  }
}

function retryAfterMs(response: Response): number | undefined {
  const retryAfter = response.headers.get('retry-after')
  if (!retryAfter) return undefined
  const seconds = Number(retryAfter)
  return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : undefined
}

function emptySourceLoadContext(): SourceLoadContext {
  return {
    validDateCount: 0,
    latestValidDate: null,
    recentChartDate: null,
    recentRecordCount: 0,
    ageDays: null,
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
