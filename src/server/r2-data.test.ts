// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest'
import {
  activeManifestKey,
  handleLovelessDataRequest,
  type PrivateR2Bucket,
  type R2ObjectBody,
  type R2ObjectMetadata,
} from './r2-data'

const uploaded = new Date('2026-11-30T12:00:00.000Z')
const version = 'release-test-1'
const parquetKey = `releases/${version}/song_analysis.parquet`
const summaryKey = `releases/${version}/summary.json`
const parquetBytes = new TextEncoder().encode('0123456789')
const manifestBytes = new TextEncoder().encode(
  JSON.stringify({
    schemaVersion: 2,
    status: 'published',
    datasetVersion: version,
    generatedAt: uploaded.toISOString(),
    rowCount: 0,
    yearRange: [],
    sources: ['sample'],
    rubricVersion: 'rubric-test',
    judgmentModel: 'test-model',
    files: [
      {
        name: 'song_analysis.parquet',
        path: parquetKey,
        rows: 0,
        bytes: 10,
        sha256: '0'.repeat(64),
      },
      { name: 'summary.json', path: summaryKey, rows: 0, bytes: 2, sha256: '1'.repeat(64) },
    ],
    limitations: [],
  }),
)

class MockBucket implements PrivateR2Bucket {
  readonly getCalls: Array<{ key: string; range?: { offset: number; length: number } }> = []
  readonly headCalls: string[] = []
  pointer: Uint8Array | null = manifestBytes
  missingFile = false
  rangeFailure = false

  async head(key: string): Promise<R2ObjectMetadata | null> {
    this.headCalls.push(key)
    if (key === parquetKey)
      return this.missingFile ? null : this.metadata(parquetBytes.byteLength, '"parquet-etag"')
    if (key === summaryKey) return this.metadata(2, '"summary-etag"')
    return null
  }

  async get(
    key: string,
    options?: { range?: { offset: number; length: number } },
  ): Promise<R2ObjectBody | null> {
    this.getCalls.push({ key, range: options?.range })
    if (key === parquetKey && options?.range && this.rangeFailure) {
      throw new Error('R2 range became unsatisfiable (10039)')
    }
    if (key === activeManifestKey) {
      if (!this.pointer) return null
      return this.object(this.pointer, '"manifest-etag"')
    }
    if (key !== parquetKey && key !== summaryKey) return null
    if (this.missingFile) return null
    const body = key === parquetKey ? parquetBytes : new TextEncoder().encode('{}')
    const range = options?.range
    const selected = range ? body.slice(range.offset, range.offset + range.length) : body
    return this.object(selected, key === parquetKey ? '"parquet-etag"' : '"summary-etag"')
  }

  private metadata(size: number, httpEtag: string): R2ObjectMetadata {
    return { size, httpEtag, uploaded }
  }

  private object(bytes: Uint8Array, httpEtag: string): R2ObjectBody {
    return {
      ...this.metadata(bytes.byteLength, httpEtag),
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(bytes)
          controller.close()
        },
      }),
    }
  }
}

const url = (key: string) => `https://projects.scottdraper.io/loveless/data/${key}`

describe('private Loveless R2 endpoint', () => {
  it('serves full and single, open-ended, and suffix byte ranges without forwarding raw headers', async () => {
    for (const [header, expectedRange, expectedBody] of [
      ['bytes=2-5', { offset: 2, length: 4 }, '2345'],
      ['bytes=5-5', { offset: 5, length: 1 }, '5'],
      ['bytes=7-', { offset: 7, length: 3 }, '789'],
      ['bytes=-3', { offset: 7, length: 3 }, '789'],
    ] as const) {
      const bucket = new MockBucket()
      const response = await handleLovelessDataRequest(
        new Request(url(parquetKey), { headers: { Range: header } }),
        bucket,
      )
      expect(response.status).toBe(206)
      expect(response.headers.get('Content-Range')).toBe(
        `bytes ${expectedRange.offset}-${expectedRange.offset + expectedRange.length - 1}/10`,
      )
      expect(response.headers.get('Content-Length')).toBe(String(expectedRange.length))
      expect(response.headers.get('Accept-Ranges')).toBe('bytes')
      expect(await response.text()).toBe(expectedBody)
      expect(bucket.getCalls.filter((call) => call.key === parquetKey)).toEqual([
        { key: parquetKey, range: expectedRange },
      ])
    }

    const bucket = new MockBucket()
    const full = await handleLovelessDataRequest(new Request(url(parquetKey)), bucket)
    expect(full.status).toBe(200)
    expect(await full.text()).toBe('0123456789')
    expect(bucket.getCalls.at(-1)).toEqual({ key: parquetKey, range: undefined })
  })

  it('rejects malformed, empty, multiple, reversed, and unsatisfiable ranges before reading the file body', async () => {
    for (const range of ['', 'bytes=1-2,4-5', 'items=1-2', 'bytes=8-3', 'bytes=10-', 'bytes=-0']) {
      const bucket = new MockBucket()
      const request = new Request(url(parquetKey), { headers: { Range: range } })
      const response = await handleLovelessDataRequest(request, bucket)
      expect(response.status, range).toBe(416)
      expect(response.headers.get('Content-Range')).toBe('bytes */10')
      expect(bucket.getCalls.filter((call) => call.key === parquetKey)).toEqual([])
    }

    const staleIfRangeBucket = new MockBucket()
    const malformedWithStaleIfRange = await handleLovelessDataRequest(
      new Request(url(parquetKey), {
        headers: { Range: 'bytes=1-2,4-5', 'If-Range': '"old-etag"' },
      }),
      staleIfRangeBucket,
    )
    expect(malformedWithStaleIfRange.status).toBe(416)
    expect(staleIfRangeBucket.getCalls.filter((call) => call.key === parquetKey)).toEqual([])
  })

  it('returns 416 when R2 rejects a prevalidated range and never retries as a full read', async () => {
    const bucket = new MockBucket()
    bucket.rangeFailure = true
    const response = await handleLovelessDataRequest(
      new Request(url(parquetKey), { headers: { Range: 'bytes=0-1' } }),
      bucket,
    )
    expect(response.status).toBe(416)
    expect(response.headers.get('Content-Range')).toBe('bytes */10')
    expect(bucket.getCalls.filter((call) => call.key === parquetKey)).toEqual([
      { key: parquetKey, range: { offset: 0, length: 2 } },
    ])
  })

  it('honors ETag and date validators and uses If-Range to choose partial or full responses', async () => {
    const notModified = await handleLovelessDataRequest(
      new Request(url(parquetKey), { headers: { 'If-None-Match': '"parquet-etag"' } }),
      new MockBucket(),
    )
    expect(notModified.status).toBe(304)
    expect(notModified.headers.get('ETag')).toBe('"parquet-etag"')

    const dateNotModified = await handleLovelessDataRequest(
      new Request(url(parquetKey), { headers: { 'If-Modified-Since': uploaded.toUTCString() } }),
      new MockBucket(),
    )
    expect(dateNotModified.status).toBe(304)

    const rangeBucket = new MockBucket()
    const ranged = await handleLovelessDataRequest(
      new Request(url(parquetKey), {
        headers: { Range: 'bytes=0-1', 'If-Range': '"parquet-etag"' },
      }),
      rangeBucket,
    )
    expect(ranged.status).toBe(206)
    expect(rangeBucket.getCalls.at(-1)?.range).toEqual({ offset: 0, length: 2 })

    const changedBucket = new MockBucket()
    const full = await handleLovelessDataRequest(
      new Request(url(parquetKey), { headers: { Range: 'bytes=0-1', 'If-Range': '"stale-etag"' } }),
      changedBucket,
    )
    expect(full.status).toBe(200)
    expect(changedBucket.getCalls.at(-1)).toEqual({ key: parquetKey, range: undefined })

    const dateBucket = new MockBucket()
    const dateRange = await handleLovelessDataRequest(
      new Request(url(parquetKey), {
        headers: { Range: 'bytes=0-1', 'If-Range': uploaded.toUTCString() },
      }),
      dateBucket,
    )
    expect(dateRange.status).toBe(206)
    expect(dateBucket.getCalls.at(-1)?.range).toEqual({ offset: 0, length: 2 })
  })

  it('returns bodyless HEAD metadata equivalent to GET, including ranges', async () => {
    const bucket = new MockBucket()
    const getResponse = await handleLovelessDataRequest(new Request(url(parquetKey)), bucket)
    const head = await handleLovelessDataRequest(
      new Request(url(parquetKey), { method: 'HEAD' }),
      bucket,
    )
    expect(head.status).toBe(200)
    expect(head.body).toBeNull()
    for (const header of [
      'Content-Type',
      'Content-Length',
      'ETag',
      'Last-Modified',
      'Accept-Ranges',
    ]) {
      expect(head.headers.get(header)).toBe(getResponse.headers.get(header))
    }
    expect(bucket.getCalls.filter((call) => call.key === parquetKey)).toHaveLength(1)

    const rangedHeadBucket = new MockBucket()
    const ranged = await handleLovelessDataRequest(
      new Request(url(parquetKey), { method: 'HEAD', headers: { Range: 'bytes=1-3' } }),
      rangedHeadBucket,
    )
    expect(ranged.status).toBe(206)
    expect(ranged.body).toBeNull()
    expect(ranged.headers.get('Content-Range')).toBe('bytes 1-3/10')
    expect(rangedHeadBucket.getCalls.filter((call) => call.key === parquetKey)).toHaveLength(0)
  })

  it('allows only active manifest-listed data, rejecting traversal before any R2 read', async () => {
    for (const path of [
      'unknown',
      'releases/%2e%2e/secret',
      'releases/release-test-1/%2Fsummary.json',
    ]) {
      const bucket = new MockBucket()
      const response = await handleLovelessDataRequest(new Request(url(path)), bucket)
      expect(response.status, path).toBe(404)
      expect(bucket.getCalls).toEqual([])
      expect(bucket.headCalls).toEqual([])
    }

    const wrongVersionBucket = new MockBucket()
    const wrongVersion = await handleLovelessDataRequest(
      new Request(url('releases/other/song_analysis.parquet')),
      wrongVersionBucket,
    )
    expect(wrongVersion.status).toBe(404)
    expect(wrongVersionBucket.getCalls.map((call) => call.key)).toEqual([activeManifestKey])
    expect(wrongVersionBucket.headCalls).toEqual([])

    const manifestBucket = new MockBucket()
    const manifest = await handleLovelessDataRequest(
      new Request(url('manifest.json')),
      manifestBucket,
    )
    expect(manifest.status).toBe(200)
    expect(await manifest.json()).toMatchObject({ datasetVersion: version })

    const unlistedBucket = new MockBucket()
    const unlisted = await handleLovelessDataRequest(
      new Request(url(`releases/${version}/unknown.bin`)),
      unlistedBucket,
    )
    expect(unlisted.status).toBe(404)
    expect(unlistedBucket.headCalls).toEqual([])
  })

  it('reports missing pointer and listed objects as unavailable, and rejects writes', async () => {
    const noPointer = new MockBucket()
    noPointer.pointer = null
    expect(
      (await handleLovelessDataRequest(new Request(url('manifest.json')), noPointer)).status,
    ).toBe(503)

    const noObject = new MockBucket()
    noObject.missingFile = true
    expect((await handleLovelessDataRequest(new Request(url(parquetKey)), noObject)).status).toBe(
      503,
    )

    expect(
      (
        await handleLovelessDataRequest(
          new Request(url(parquetKey), { method: 'POST' }),
          new MockBucket(),
        )
      ).status,
    ).toBe(405)
    expect((await handleLovelessDataRequest(new Request(url(parquetKey)), undefined)).status).toBe(
      503,
    )
  })
})
