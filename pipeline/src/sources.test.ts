// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { BillboardSource, CommunityJsonSource } from './sources'

const checkTime = new Date('2024-01-15T12:00:00Z')

async function fixture(name: string): Promise<string> {
  return readFile(new URL(`../fixtures/community/${name}`, import.meta.url), 'utf8')
}

function fixtureFetcher(validDatesFile = 'valid-dates.json', recentFile = 'valid-chart.json') {
  return (async (input: URL | RequestInfo) => {
    const url = input instanceof Request ? input.url : input.toString()
    if (url.endsWith('/valid_dates.json')) {
      return new Response(await fixture(validDatesFile), {
        status: 200,
        headers: {
          etag: '"valid-dates-fixture"',
          'last-modified': 'Mon, 15 Jan 2024 00:00:00 GMT',
        },
      })
    }
    if (url.endsWith('/recent.json')) {
      return new Response(await fixture(recentFile), {
        status: 200,
        headers: { etag: '"recent-fixture"' },
      })
    }
    throw new Error(`Unexpected fixture URL: ${url}`)
  }) as typeof fetch
}

function historyFixtureFetcher() {
  return (async (input: URL | RequestInfo) => {
    const url = input instanceof Request ? input.url : input.toString()
    if (url.endsWith('/valid_dates.json')) {
      return new Response(await fixture('valid-dates.json'), { status: 200 })
    }
    if (url.endsWith('/all.json')) {
      const chart = JSON.parse(await fixture('valid-chart.json')) as {
        date: string
        data: unknown[]
      }
      return new Response(JSON.stringify([{ ...chart, date: '2024-01-01' }, chart]), {
        status: 200,
      })
    }
    throw new Error(`Unexpected history fixture URL: ${url}`)
  }) as typeof fetch
}

describe('chart source contracts', () => {
  it('normalizes a valid injected Billboard snapshot without network access', async () => {
    const source = new BillboardSource(
      'https://source.test/chart',
      async () =>
        new Response(
          JSON.stringify({
            records: [
              {
                source: 'billboard',
                chartType: 'annual-snapshot',
                chartDate: '2020-12-31',
                year: 2020,
                rank: 1,
                title: ' First  Light ',
                artist: 'The Paper Satellites',
              },
            ],
          }),
          { status: 200 },
        ),
    )
    const snapshot = await source.fetchSnapshot()
    expect(snapshot.source).toBe('billboard')
    expect(snapshot.contentHash).toMatch(/^[a-f0-9]{64}$/)
    expect(snapshot.records[0]?.title).toBe('First Light')
  })

  it('fails loudly when the source contract is malformed', async () => {
    const source = new BillboardSource('https://source.test/chart', async () => new Response('{}'))
    await expect(source.fetchSnapshot()).rejects.toThrow('no records array')
  })

  it('rejects records attributed to a different source', async () => {
    const source = new BillboardSource(
      'https://source.test/chart',
      async () =>
        new Response(
          JSON.stringify({
            records: [
              {
                source: 'untrusted-source',
                chartType: 'annual-snapshot',
                chartDate: '2020-12-31',
                year: 2020,
                rank: 1,
                title: 'A Song',
                artist: 'An Artist',
              },
            ],
          }),
        ),
    )
    await expect(source.fetchSnapshot()).rejects.toThrow('unexpected source')
  })

  it('validates the community source and reports coverage plus response metadata', async () => {
    const source = new CommunityJsonSource({
      baseUrl: 'https://fixture.test/community',
      fetcher: fixtureFetcher(),
      now: () => checkTime,
    })

    const report = await source.checkHealth()
    expect(report.ok).toBe(true)
    expect(report.validDateCount).toBe(2)
    expect(report.latestValidDate).toBe('2024-01-08')
    expect(report.recentChartDate).toBe('2024-01-08')
    expect(report.recentRecordCount).toBe(100)
    expect(report.freshness.ageDays).toBe(7.5)
    expect(report.responses).toHaveLength(2)
    expect(report.responses[0]?.etag).toBe('"valid-dates-fixture"')
    expect(report.responses[1]?.sha256).toMatch(/^[a-f0-9]{64}$/)

    const snapshot = await source.fetchSnapshot()
    expect(snapshot.records).toHaveLength(100)
    expect(snapshot.records[0]).toMatchObject({
      source: 'billboard-community',
      chartType: 'weekly-hot-100',
      chartDate: '2024-01-08',
      rank: 1,
      title: 'Fixture Song 1',
      genre: 'unknown',
    })
  })

  it('fails health checks for malformed, incomplete, and duplicate-rank charts', async () => {
    const malformed = new CommunityJsonSource({
      baseUrl: 'https://fixture.test/community',
      fetcher: fixtureFetcher('valid-dates.json', 'malformed-chart.json'),
      now: () => checkTime,
    })
    const incomplete = new CommunityJsonSource({
      baseUrl: 'https://fixture.test/community',
      fetcher: fixtureFetcher('valid-dates.json', 'incomplete-chart.json'),
      now: () => checkTime,
    })
    const duplicate = new CommunityJsonSource({
      baseUrl: 'https://fixture.test/community',
      fetcher: fixtureFetcher('valid-dates.json', 'duplicate-rank-chart.json'),
      now: () => checkTime,
    })

    await expect(malformed.checkHealth()).resolves.toMatchObject({ ok: false })
    await expect(incomplete.checkHealth()).resolves.toMatchObject({
      ok: false,
      errors: [expect.stringContaining('exactly 100 records')],
    })
    await expect(duplicate.checkHealth()).resolves.toMatchObject({
      ok: false,
      errors: [expect.stringContaining('duplicate ranks')],
    })
    await expect(malformed.checkHealth()).resolves.toMatchObject({
      errors: [expect.stringContaining('failed schema validation')],
    })
  })

  it('ingests complete history and derives one annual row per song per year', async () => {
    const source = new CommunityJsonSource({
      baseUrl: 'https://fixture.test/community',
      fetcher: historyFixtureFetcher(),
      now: () => checkTime,
    })

    const snapshot = await source.fetchHistory('2024-01-08')
    expect(snapshot.validDateCount).toBe(2)
    expect(snapshot.chartCount).toBe(2)
    expect(snapshot.selectedChartCount).toBe(2)
    expect(snapshot.excludedFutureDateCount).toBe(0)
    expect(snapshot.records).toHaveLength(300)
    expect(snapshot.records.filter((row) => row.chartType === 'weekly-hot-100')).toHaveLength(200)
    expect(snapshot.records.filter((row) => row.chartType === 'annual-snapshot')).toHaveLength(100)

    const cutoffSnapshot = await source.fetchHistory('2024-01-01')
    expect(cutoffSnapshot.selectedChartCount).toBe(1)
    expect(cutoffSnapshot.excludedFutureDateCount).toBe(1)
    expect(cutoffSnapshot.records).toHaveLength(200)
  })

  it('rejects a source whose latest valid date is stale', async () => {
    const source = new CommunityJsonSource({
      baseUrl: 'https://fixture.test/community',
      fetcher: fixtureFetcher('stale-valid-dates.json'),
      now: () => checkTime,
      maxAgeDays: 3,
    })

    const report = await source.checkHealth()
    expect(report.ok).toBe(false)
    expect(report.freshness.ageDays).toBe(7.5)
    expect(report.errors[0]).toContain('freshness check failed')
  })

  it('allows a chart date slightly ahead of the check clock', async () => {
    const source = new CommunityJsonSource({
      baseUrl: 'https://fixture.test/community',
      fetcher: fixtureFetcher(),
      now: () => new Date('2024-01-06T12:00:00Z'),
      maxFutureDays: 7,
    })

    const report = await source.checkHealth()
    expect(report.ok).toBe(true)
    expect(report.freshness.ageDays).toBe(-1.5)
  })

  it('retries transient HTTP failures with exponential backoff', async () => {
    let validDatesAttempts = 0
    const delays: number[] = []
    const fetcher = async (input: URL | RequestInfo) => {
      const url = input instanceof Request ? input.url : input.toString()
      if (url.endsWith('/valid_dates.json') && validDatesAttempts++ === 0) {
        return new Response('temporary failure', { status: 503 })
      }
      return fixtureFetcher()(url)
    }
    const source = new CommunityJsonSource({
      baseUrl: 'https://fixture.test/community',
      fetcher,
      now: () => checkTime,
      maxRetries: 1,
      retryDelayMs: 7,
      sleep: async (milliseconds) => {
        delays.push(milliseconds)
      },
    })

    const report = await source.checkHealth()
    expect(report.ok).toBe(true)
    expect(validDatesAttempts).toBe(2)
    expect(delays).toEqual([7])
  })

  it('uses cached validators when the source returns 304 Not Modified', async () => {
    const calls: Array<{ url: string; ifNoneMatch: string | null }> = []
    const counts = new Map<string, number>()
    const fetcher = async (input: URL | RequestInfo, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : input.toString()
      const count = (counts.get(url) ?? 0) + 1
      counts.set(url, count)
      calls.push({ url, ifNoneMatch: new Headers(init?.headers).get('if-none-match') })
      if (count > 1) return new Response(null, { status: 304 })
      return fixtureFetcher()(url)
    }
    const source = new CommunityJsonSource({
      baseUrl: 'https://fixture.test/community',
      fetcher,
      now: () => checkTime,
    })

    await expect(source.checkHealth()).resolves.toMatchObject({ ok: true })
    const secondReport = await source.checkHealth()
    expect(secondReport.ok).toBe(true)
    expect(calls[2]?.ifNoneMatch).toBe('"valid-dates-fixture"')
    expect(calls[3]?.ifNoneMatch).toBe('"recent-fixture"')
    expect(secondReport.responses.map((response) => response.status)).toEqual([304, 304])
  })
})
