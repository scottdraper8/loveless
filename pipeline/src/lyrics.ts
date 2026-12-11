// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { createHash } from 'node:crypto'
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { normalizeIdentityText } from './normalize'
import type { EvidenceSource, MatchQuality } from './schema'

export type SongIdentity = { songId: string; title: string; artist: string }

export type EvidenceStatus = 'found' | 'instrumental' | 'not-found' | 'ambiguous' | 'error'

export type LyricEvidence = {
  songId: string
  status: EvidenceStatus
  source: EvidenceSource
  matchQuality: MatchQuality
  providerId: string | null
  url: string | null
  fetchedAt: string
  error?: string
}

export type LyricRecord = LyricEvidence & { text: string | null }

export type AcquireSummary = {
  requested: number
  skippedFromCache: number
  networkRequests: number
  counts: Record<EvidenceStatus, number>
  bySource: Record<EvidenceSource, number>
  errors: string[]
}

export type LyricLibraryOptions = {
  cacheDir?: string
  fetcher?: typeof fetch
  geniusToken?: string
  delayMs?: number
  concurrency?: number
  requestTimeoutMs?: number
  notFoundTtlDays?: number
  now?: () => Date
  sleep?: (milliseconds: number) => Promise<void>
  onProgress?: (progress: {
    done: number
    total: number
    songId: string
    status: EvidenceStatus
  }) => void
}

const DEFAULT_CACHE_DIR = resolve('.cache/song-analysis')
const DEFAULT_DELAY_MS = 220
const NOT_FOUND_TTL_DAYS = 30
const USER_AGENT = 'Loveless/0.1 (https://projects.scottdraper.io/loveless; lyric matching)'
const RETRYABLE = new Set([408, 425, 429, 500, 502, 503, 504])

/**
 * Local, resumable lyric acquisition. Text lives only in the ignored cache
 * directory: it is never written to Git, Parquet, summaries or R2.
 */
export class LyricLibrary {
  private readonly cacheDir: string
  private readonly lyricsDir: string
  private readonly indexPath: string
  private readonly fetcher: typeof fetch
  private readonly geniusToken?: string
  private readonly delayMs: number
  private readonly concurrency: number
  private readonly requestTimeoutMs: number
  private readonly notFoundTtlMs: number
  private readonly now: () => Date
  private readonly sleep: (milliseconds: number) => Promise<void>
  private readonly onProgress?: LyricLibraryOptions['onProgress']
  private readonly index = new Map<string, LyricEvidence>()
  private readonly texts = new Map<string, string>()
  private networkRequests = 0
  // Genius lyric pages answer 403 for most requests. Once a page is blocked,
  // skip both its search and page for the rest of the run instead of spending
  // two requests per song on an endpoint that will not answer.
  private geniusPagesBlocked = false

  constructor(options: LyricLibraryOptions = {}) {
    this.cacheDir = options.cacheDir ?? DEFAULT_CACHE_DIR
    this.lyricsDir = join(this.cacheDir, 'lyrics')
    this.indexPath = join(this.cacheDir, 'lyrics-index.jsonl')
    this.fetcher = options.fetcher ?? fetch
    this.geniusToken = options.geniusToken
    this.delayMs = options.delayMs ?? DEFAULT_DELAY_MS
    this.concurrency = Math.max(1, options.concurrency ?? 4)
    this.requestTimeoutMs = options.requestTimeoutMs ?? 20_000
    this.notFoundTtlMs = (options.notFoundTtlDays ?? NOT_FOUND_TTL_DAYS) * 24 * 60 * 60 * 1000
    this.now = options.now ?? (() => new Date())
    this.sleep = options.sleep ?? ((ms) => new Promise((done) => setTimeout(done, ms)))
    this.onProgress = options.onProgress
  }

  static async open(options: LyricLibraryOptions = {}): Promise<LyricLibrary> {
    const library = new LyricLibrary(options)
    await library.load()
    return library
  }

  async load(): Promise<void> {
    try {
      const content = await readFile(this.indexPath, 'utf8')
      for (const line of content.split('\n')) {
        if (!line.trim()) continue
        const entry = JSON.parse(line) as LyricEvidence
        this.index.set(entry.songId, entry)
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
    for (const [songId, entry] of [...this.index]) {
      if (entry.status !== 'found') continue
      try {
        this.texts.set(songId, await readFile(this.lyricPath(songId), 'utf8'))
      } catch {
        // An index entry without its body is stale coverage; re-acquire it.
        this.index.delete(songId)
      }
    }
  }

  getEvidence(songId: string): LyricEvidence | null {
    return this.index.get(songId) ?? null
  }

  getText(songId: string): string | null {
    return this.texts.get(songId) ?? null
  }

  async acquire(songs: readonly SongIdentity[]): Promise<AcquireSummary> {
    await mkdir(this.lyricsDir, { recursive: true })
    const counts: Record<EvidenceStatus, number> = {
      found: 0,
      instrumental: 0,
      'not-found': 0,
      ambiguous: 0,
      error: 0,
    }
    const bySource: Record<EvidenceSource, number> = {
      lrclib: 0,
      genius: 0,
      'lyrics-ovh': 0,
      none: 0,
    }
    const errors: string[] = []
    let skippedFromCache = 0
    this.networkRequests = 0
    let done = 0
    let writeChain: Promise<void> = Promise.resolve()

    const process = async (song: SongIdentity) => {
      const cached = this.index.get(song.songId)
      let evidence: LyricEvidence
      if (cached && !this.isStale(cached)) {
        skippedFromCache += 1
        evidence = cached
      } else {
        try {
          evidence = await this.resolve(song)
        } catch (error) {
          // A single unreachable provider must not abort a catalog run; the
          // failure is recorded and retried on the next run.
          evidence = this.evidence(song, {
            status: 'error',
            source: 'none',
            matchQuality: 'none',
            providerId: null,
            url: null,
            fetchedAt: this.now().toISOString(),
            error: `Acquisition failed: ${errorMessage(error)}`,
          })
        }
        this.index.set(song.songId, evidence)
        const line = `${JSON.stringify(evidence)}\n`
        writeChain = writeChain.then(() => appendFile(this.indexPath, line, 'utf8'))
        if (evidence.error) errors.push(`${song.songId}: ${evidence.error}`)
      }
      counts[evidence.status] += 1
      bySource[evidence.source] += 1
      done += 1
      this.onProgress?.({ done, total: songs.length, songId: song.songId, status: evidence.status })
    }

    let next = 0
    const workers = Array.from({ length: Math.min(this.concurrency, songs.length) }, async () => {
      while (next < songs.length) {
        const song = songs[next]!
        next += 1
        await process(song)
      }
    })
    await Promise.all(workers)
    await writeChain

    return {
      requested: songs.length,
      skippedFromCache,
      networkRequests: this.networkRequests,
      counts,
      bySource,
      errors: errors.slice(0, 20),
    }
  }

  private isStale(entry: LyricEvidence): boolean {
    if (entry.status === 'found' || entry.status === 'instrumental') return false
    if (entry.status === 'error') return true
    const fetched = Date.parse(entry.fetchedAt)
    return !Number.isFinite(fetched) || this.now().getTime() - fetched > this.notFoundTtlMs
  }

  private async resolve(song: SongIdentity): Promise<LyricEvidence> {
    const fetchedAt = this.now().toISOString()
    const lrclib = await this.tryLrclib(song, fetchedAt)
    if (lrclib.status !== 'not-found') return lrclib
    if (!this.geniusToken) return lrclib
    const genius = await this.tryGenius(song, fetchedAt)
    if (genius.status !== 'not-found' && genius.status !== 'error') return genius
    // Genius search often succeeds while its lyric pages are blocked, so the
    // remaining songs get one last pass through a provider keyed by artist and
    // title. Ambiguous LRCLIB matches never reach this point: a second provider
    // must not silently resolve a disagreement the first one reported.
    const ovh = await this.tryLyricsOvh(song, fetchedAt)
    if (ovh.status === 'found') return ovh
    return genius.status === 'error' ? genius : ovh
  }

  private async tryLyricsOvh(song: SongIdentity, fetchedAt: string): Promise<LyricEvidence> {
    const url = `https://api.lyrics.ovh/v1/${encodeURIComponent(song.artist)}/${encodeURIComponent(song.title)}`
    let payload: unknown | null
    try {
      payload = await this.requestJson(url)
    } catch (error) {
      return this.evidence(song, {
        status: 'error',
        source: 'lyrics-ovh',
        matchQuality: 'none',
        providerId: null,
        url,
        fetchedAt,
        error: `Lyrics.ovh request failed: ${errorMessage(error)}`,
      })
    }
    const lyrics = (payload as { lyrics?: unknown } | null)?.lyrics
    if (typeof lyrics !== 'string' || !lyrics.trim()) {
      return this.evidence(song, {
        status: 'not-found',
        source: 'none',
        matchQuality: 'none',
        providerId: null,
        url,
        fetchedAt,
      })
    }
    return this.storeFound(song, {
      text: lyrics,
      source: 'lyrics-ovh',
      matchQuality: 'verified-search',
      providerId: '',
      url,
      fetchedAt,
    })
  }

  private async tryLrclib(song: SongIdentity, fetchedAt: string): Promise<LyricEvidence> {
    const exactUrl = `https://lrclib.net/api/get?track_name=${encodeURIComponent(song.title)}&artist_name=${encodeURIComponent(song.artist)}`
    const exact = await this.requestJson(exactUrl)
    if (exact && typeof exact === 'object') {
      const record = exact as LrclibRecord
      if (matchesRecording(record, song)) {
        if (record.instrumental) {
          return this.evidence(song, {
            status: 'instrumental',
            source: 'lrclib',
            matchQuality: 'exact',
            providerId: String(record.id ?? ''),
            url: exactUrl,
            fetchedAt,
          })
        }
        if (record.plainLyrics?.trim()) {
          return this.storeFound(song, {
            text: record.plainLyrics,
            source: 'lrclib',
            matchQuality: 'exact',
            providerId: String(record.id ?? ''),
            url: exactUrl,
            fetchedAt,
          })
        }
      }
    }

    const searchUrl = `https://lrclib.net/api/search?track_name=${encodeURIComponent(song.title)}&artist_name=${encodeURIComponent(song.artist)}`
    const search = await this.requestJson(searchUrl)
    if (!Array.isArray(search)) {
      return this.evidence(song, {
        status: 'not-found',
        source: 'none',
        matchQuality: 'none',
        providerId: null,
        url: searchUrl,
        fetchedAt,
      })
    }
    const candidates = (search as LrclibRecord[]).filter(
      (record) =>
        normalizeIdentityText(record.trackName ?? '') === normalizeIdentityText(song.title) &&
        artistAgrees(record.artistName ?? '', song.artist),
    )
    return this.chooseCandidate(song, candidates, 'lrclib', searchUrl, fetchedAt)
  }

  private async chooseCandidate(
    song: SongIdentity,
    candidates: LrclibRecord[],
    source: EvidenceSource,
    url: string,
    fetchedAt: string,
  ): Promise<LyricEvidence> {
    const withText = candidates.filter((candidate) => candidate.plainLyrics?.trim())
    if (withText.length === 0) {
      const instrumental = candidates.find((candidate) => candidate.instrumental)
      if (instrumental) {
        return this.evidence(song, {
          status: 'instrumental',
          source,
          matchQuality: 'verified-search',
          providerId: String(instrumental.id ?? ''),
          url,
          fetchedAt,
        })
      }
      return this.evidence(song, {
        status: 'not-found',
        source: 'none',
        matchQuality: 'none',
        providerId: null,
        url,
        fetchedAt,
      })
    }
    const distinctRecordings = new Set(
      withText.map(
        (candidate) =>
          `${normalizeKey(candidate.trackName)}::${normalizeKey(candidate.artistName)}`,
      ),
    )
    if (distinctRecordings.size > 1) {
      return this.evidence(song, {
        status: 'ambiguous',
        source,
        matchQuality: 'ambiguous',
        providerId: null,
        url,
        fetchedAt,
      })
    }
    const chosen = withText[0]!
    return this.storeFound(song, {
      text: chosen.plainLyrics!,
      source,
      matchQuality: 'verified-search',
      providerId: String(chosen.id ?? ''),
      url,
      fetchedAt,
    })
  }

  private async tryGenius(song: SongIdentity, fetchedAt: string): Promise<LyricEvidence> {
    const searchUrl = `https://api.genius.com/search?q=${encodeURIComponent(`${song.title} ${song.artist}`)}`
    if (this.geniusPagesBlocked) {
      return this.evidence(song, {
        status: 'not-found',
        source: 'none',
        matchQuality: 'none',
        providerId: null,
        url: searchUrl,
        fetchedAt,
      })
    }
    const payload = await this.requestJson(searchUrl, {
      Authorization: `Bearer ${this.geniusToken}`,
    })
    const hits = (payload as { response?: { hits?: GeniusHit[] } } | null)?.response?.hits
    if (!Array.isArray(hits)) {
      return this.evidence(song, {
        status: 'error',
        source: 'none',
        matchQuality: 'none',
        providerId: null,
        url: searchUrl,
        fetchedAt,
        error: 'Genius search returned no hits array',
      })
    }
    const candidates = hits
      .map((hit) => hit.result)
      .filter(
        (result) =>
          normalizeIdentityText(result.title) === normalizeIdentityText(song.title) &&
          artistAgrees(result.primary_artist?.name ?? '', song.artist),
      )
    if (candidates.length === 0) {
      return this.evidence(song, {
        status: 'not-found',
        source: 'none',
        matchQuality: 'none',
        providerId: null,
        url: searchUrl,
        fetchedAt,
      })
    }
    const distinct = new Set(candidates.map((candidate) => normalizeKey(candidate.title)))
    if (candidates.length > 1 && distinct.size > 1) {
      return this.evidence(song, {
        status: 'ambiguous',
        source: 'genius',
        matchQuality: 'ambiguous',
        providerId: null,
        url: searchUrl,
        fetchedAt,
      })
    }
    const chosen = candidates[0]!
    const pageUrl = chosen.url
    this.networkRequests += 1
    await this.sleep(this.delayMs)
    let html: string
    try {
      html = await this.requestText(pageUrl)
    } catch (error) {
      const message = errorMessage(error)
      if (/HTTP 403/.test(message)) this.geniusPagesBlocked = true
      return this.evidence(song, {
        status: 'error',
        source: 'genius',
        matchQuality: 'none',
        providerId: String(chosen.id ?? ''),
        url: pageUrl,
        fetchedAt,
        error: `Genius page request failed: ${message}`,
      })
    }
    const text = extractGeniusLyrics(html)
    if (!text) {
      return this.evidence(song, {
        status: 'error',
        source: 'genius',
        matchQuality: 'none',
        providerId: String(chosen.id ?? ''),
        url: pageUrl,
        fetchedAt,
        error: 'Genius page did not expose lyric containers',
      })
    }
    return this.storeFound(song, {
      text,
      source: 'genius',
      matchQuality: 'verified-search',
      providerId: String(chosen.id ?? ''),
      url: pageUrl,
      fetchedAt,
    })
  }

  private evidence(song: SongIdentity, evidence: Omit<LyricEvidence, 'songId'>): LyricEvidence {
    this.texts.delete(song.songId)
    return { songId: song.songId, ...evidence }
  }

  private async storeFound(
    song: SongIdentity,
    found: {
      text: string
      source: EvidenceSource
      matchQuality: MatchQuality
      providerId: string
      url: string
      fetchedAt: string
    },
  ): Promise<LyricEvidence> {
    await mkdir(this.lyricsDir, { recursive: true })
    await writeFile(this.lyricPath(song.songId), found.text, 'utf8')
    this.texts.set(song.songId, found.text)
    return {
      songId: song.songId,
      status: 'found',
      source: found.source,
      matchQuality: found.matchQuality,
      providerId: found.providerId,
      url: found.url,
      fetchedAt: found.fetchedAt,
    }
  }

  private lyricPath(songId: string): string {
    return join(this.lyricsDir, `${songId}.txt`)
  }

  private async requestJson(
    url: string,
    headers: Record<string, string> = {},
  ): Promise<unknown | null> {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      this.networkRequests += 1
      await this.sleep(this.delayMs)
      let response: Response
      try {
        response = await this.fetcher(url, {
          headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', ...headers },
          signal: AbortSignal.timeout(this.requestTimeoutMs),
        })
      } catch (error) {
        if (attempt === 2) throw new Error(`Request failed: ${errorMessage(error)}`)
        await this.sleep(this.delayMs * 2 ** attempt)
        continue
      }
      if (response.status === 404) return null
      if (RETRYABLE.has(response.status)) {
        if (attempt === 2) return null
        await this.sleep(this.delayMs * 2 ** attempt)
        continue
      }
      if (!response.ok) return null
      try {
        return await response.json()
      } catch {
        return null
      }
    }
    return null
  }

  private async requestText(url: string): Promise<string> {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      this.networkRequests += 1
      await this.sleep(this.delayMs)
      let response: Response
      try {
        response = await this.fetcher(url, {
          headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
          signal: AbortSignal.timeout(this.requestTimeoutMs),
        })
      } catch (error) {
        if (attempt === 2) throw error
        await this.sleep(this.delayMs * 2 ** attempt)
        continue
      }
      if (RETRYABLE.has(response.status) && attempt < 2) {
        await this.sleep(this.delayMs * 2 ** attempt)
        continue
      }
      // A non-retryable status such as 403 will not change on a retry, so fail
      // fast instead of spending the backoff budget on it.
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return await response.text()
    }
    throw new Error('Genius page request exhausted retries')
  }
}

type LrclibRecord = {
  id?: number
  trackName?: string
  artistName?: string
  instrumental?: boolean
  plainLyrics?: string | null
}

type GeniusHit = {
  result: {
    id?: number
    title: string
    url: string
    primary_artist?: { name?: string }
  }
}

function normalizeKey(value: string | undefined): string {
  return normalizeIdentityText(value ?? '')
}

function matchesRecording(record: LrclibRecord, song: SongIdentity): boolean {
  return (
    normalizeKey(record.trackName) === normalizeKey(song.title) &&
    artistAgrees(record.artistName ?? '', song.artist)
  )
}

/**
 * Artist credit must agree, allowing for collaborations and featured artists.
 * Either direction of containment is accepted, which is why a search result is
 * recorded as `verified-search` rather than `exact`.
 */
export function artistAgrees(candidate: string, requested: string): boolean {
  const left = normalizeKey(candidate)
  const right = normalizeKey(requested)
  if (!left || !right) return false
  if (left === right) return true
  const leftTokens = new Set(left.split(' ').filter(Boolean))
  const rightTokens = new Set(right.split(' ').filter(Boolean))
  const [small, large] =
    leftTokens.size <= rightTokens.size ? [leftTokens, rightTokens] : [rightTokens, leftTokens]
  let shared = 0
  for (const token of small) if (large.has(token)) shared += 1
  return small.size > 0 && shared / small.size >= 0.8
}

/**
 * Extracts lyric text from Genius pages without a DOM dependency. Genius wraps
 * lyrics in one or more `data-lyrics-container="true"` divs that may nest.
 */
export function extractGeniusLyrics(html: string): string | null {
  const blocks: string[] = []
  let cursor = 0
  while (true) {
    const marker = html.indexOf('data-lyrics-container="true"', cursor)
    if (marker === -1) break
    const openEnd = html.indexOf('>', marker)
    if (openEnd === -1) break
    const end = findClosingDiv(html, openEnd + 1)
    if (end === -1) break
    blocks.push(html.slice(openEnd + 1, end))
    cursor = end + 6
  }
  if (blocks.length === 0) return null
  const text = blocks
    .join('\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return text.length > 0 ? text : null
}

function findClosingDiv(html: string, start: number): number {
  let depth = 1
  let index = start
  const open = /<div\b[^>]*>/gi
  const close = /<\/div>/gi
  while (depth > 0) {
    open.lastIndex = index
    close.lastIndex = index
    const nextOpen = open.exec(html)
    const nextClose = close.exec(html)
    if (!nextClose) return -1
    if (nextOpen && nextOpen.index < nextClose.index) {
      depth += 1
      index = nextOpen.index + nextOpen[0].length
    } else {
      depth -= 1
      index = nextClose.index + nextClose[0].length
      if (depth === 0) return nextClose.index
    }
  }
  return -1
}

/** Short fingerprint of the evidence text for provenance without storing text. */
export function evidenceFingerprint(text: string): string {
  return createHash('sha256').update(text).digest('hex').slice(0, 16)
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
