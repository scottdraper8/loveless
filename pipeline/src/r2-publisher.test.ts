// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DuckDBInstance } from '@duckdb/node-api'
import { afterEach, describe, expect, it } from 'vitest'
import {
  type PublishObjectOptions,
  publishLocalCandidate,
  type R2PublishAdapter,
  rollbackPublishedRelease,
} from './r2-publisher'

const temporaryDirectories: string[] = []
const sourceName = 'licensed-chart-source'
const rightsRecord = {
  schemaVersion: 1,
  sources: [
    {
      name: sourceName,
      status: 'permitted',
      evidenceUrl: 'https://example.test/terms',
      reviewedAt: '2026-11-30T00:00:00.000Z',
      permittedUses: ['acquire', 'transform', 'analyze', 'public-distribution'],
    },
  ],
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  )
})

class MemoryAdapter implements R2PublishAdapter {
  readonly objects = new Map<string, { body: Uint8Array; sha256: string; etag: string }>()
  readonly calls: string[] = []
  failKey?: string
  mutatePointerBeforeCas?: boolean
  private nextEtag = 0

  async get(key: string) {
    this.calls.push(`get:${key}`)
    const object = this.objects.get(key)
    return object ? { body: object.body, etag: object.etag } : null
  }

  async put(key: string, body: Uint8Array, options: PublishObjectOptions) {
    this.calls.push(`put:${key}`)
    if (key === this.failKey) throw new Error('simulated network failure')
    if (key === 'published/manifest.json' && this.mutatePointerBeforeCas) {
      this.objects.set(key, {
        body: new TextEncoder().encode('concurrent release'),
        sha256: '',
        etag: '"concurrent-etag"',
      })
      this.mutatePointerBeforeCas = false
    }
    const current = this.objects.get(key)
    if (options.ifNoneMatch === '*' && current) return null
    if (options.ifMatch && current?.etag !== options.ifMatch) return null
    const etag = `"etag-${++this.nextEtag}"`
    this.objects.set(key, { body: body.slice(), sha256: options.sha256, etag })
    return etag
  }
}

async function candidate(
  version: string,
  options: { denied?: boolean; invalidParquet?: boolean; allAbstained?: boolean } = {},
) {
  const directory = await mkdtemp(join(tmpdir(), 'loveless-r2-test-'))
  temporaryDirectories.push(directory)
  const releaseDirectory = join(directory, 'releases', version)
  await mkdir(releaseDirectory, { recursive: true })
  const parquetPath = join(releaseDirectory, 'song_analysis.parquet')
  if (options.invalidParquet) {
    await writeFile(parquetPath, 'not parquet')
  } else {
    const row = {
      source: sourceName,
      chartType: 'weekly-hot-100',
      chartDate: '2000-01-01',
      year: 2000,
      rank: 1,
      weeksOnChart: 1,
      songId: 'song-one',
      title: 'Safe test title',
      artist: 'Safe test artist',
      genre: 'pop',
      themeAttraction: 1,
      themeDysfunction: 0,
      themeCommitment: 0,
      themeLust: 0,
      themeOther: 0,
      confidence: 0.5,
      featureMethod: 'fixture',
      classificationVersion: 'fixture-v1',
      classificationStatus: options.allAbstained ? 'abstained' : 'baseline',
      provenance: 'fixture',
    }
    const jsonPath = join(releaseDirectory, 'rows.json')
    await writeFile(jsonPath, JSON.stringify([row]))
    const instance = await DuckDBInstance.create(':memory:')
    const connection = await instance.connect()
    try {
      await connection.run(
        `COPY (SELECT * FROM read_json_auto('${jsonPath}')) TO '${parquetPath}' (FORMAT PARQUET)`,
      )
    } finally {
      connection.closeSync()
      await instance.closeSync()
    }
    await rm(jsonPath)
  }
  const parquet = await readFile(parquetPath)
  const summary = Buffer.from(
    JSON.stringify({
      schemaVersion: 1,
      datasetVersion: version,
      generatedAt: '2026-11-30T12:00:00.000Z',
      chartTypes: {
        'weekly-hot-100': {
          aggregates: [],
          genres: ['pop'],
          summary: {
            rowCount: 1,
            yearCount: 1,
            averageConfidence: 0.5,
            baselineCount: options.allAbstained ? 0 : 1,
            semanticReviewCount: 0,
            abstainedCount: options.allAbstained ? 1 : 0,
          },
        },
        'year-end-top-100': {
          aggregates: [],
          genres: [],
          summary: {
            rowCount: 0,
            yearCount: 0,
            averageConfidence: 0,
            baselineCount: 0,
            semanticReviewCount: 0,
            abstainedCount: 0,
          },
        },
      },
    }),
  )
  await writeFile(join(releaseDirectory, 'summary.json'), summary)
  const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
  const manifest = {
    schemaVersion: 1,
    status: 'published',
    datasetVersion: version,
    generatedAt: '2026-11-30T12:00:00.000Z',
    rowCount: 1,
    yearRange: [2000],
    sources: [sourceName],
    files: [
      {
        name: 'song_analysis.parquet',
        path: `releases/${version}/song_analysis.parquet`,
        rows: 1,
        bytes: parquet.byteLength,
        sha256: digest(parquet),
      },
      {
        name: 'summary.json',
        path: `releases/${version}/summary.json`,
        rows: 0,
        bytes: summary.byteLength,
        sha256: digest(summary),
      },
    ],
    limitations: [],
  }
  await writeFile(join(directory, 'manifest.json'), JSON.stringify(manifest))
  const rightsPath = join(directory, 'rights.json')
  await writeFile(
    rightsPath,
    JSON.stringify(
      options.denied
        ? { schemaVersion: 1, sources: [{ ...rightsRecord.sources[0], status: 'denied' }] }
        : rightsRecord,
    ),
  )
  return { dataDirectory: directory, rightsRecordPath: rightsPath }
}

describe('trusted R2 publisher', () => {
  it('rejects a chart-only Parquet candidate before any R2 call', async () => {
    const local = await candidate('abstained-1', { allAbstained: true })
    const adapter = new MemoryAdapter()
    await expect(publishLocalCandidate({ adapter, ...local })).rejects.toThrow(
      'no classified songs',
    )
    expect(adapter.calls).toEqual([])
  })

  it('checks local rights, schema, and checksums before any adapter call', async () => {
    const deniedCandidate = await candidate('denied-1', { denied: true })
    const deniedAdapter = new MemoryAdapter()
    await expect(
      publishLocalCandidate({ adapter: deniedAdapter, ...deniedCandidate }),
    ).rejects.toThrow(/rights.*not documented/)
    expect(deniedAdapter.calls).toEqual([])

    const invalid = await candidate('invalid-1', { invalidParquet: true })
    const invalidAdapter = new MemoryAdapter()
    await expect(publishLocalCandidate({ adapter: invalidAdapter, ...invalid })).rejects.toThrow(
      /not a valid Parquet artifact/,
    )
    expect(invalidAdapter.calls).toEqual([])

    const badChecksum = await candidate('checksum-1')
    await writeFile(join(badChecksum.dataDirectory, 'releases/checksum-1/summary.json'), '{}')
    const checksumAdapter = new MemoryAdapter()
    await expect(
      publishLocalCandidate({ adapter: checksumAdapter, ...badChecksum }),
    ).rejects.toThrow(/checksum mismatch/)
    expect(checksumAdapter.calls).toEqual([])
  })

  it('uploads immutable version objects, verifies them, then switches the pointer last', async () => {
    const local = await candidate('valid-1')
    const adapter = new MemoryAdapter()
    const manifest = await publishLocalCandidate({ adapter, ...local })
    expect(manifest.datasetVersion).toBe('valid-1')
    expect(adapter.calls[0]).toBe('get:published/manifest.json')
    expect(adapter.calls.at(-1)).toBe('put:published/manifest.json')
    expect(adapter.objects.has('releases/valid-1/manifest.json')).toBe(true)
    expect(adapter.objects.has('published/manifest.json')).toBe(true)
    const pointer = JSON.parse(
      Buffer.from(adapter.objects.get('published/manifest.json')!.body).toString(),
    )
    expect(pointer.datasetVersion).toBe('valid-1')
    expect(adapter.objects.get('releases/valid-1/song_analysis.parquet')?.sha256).toBe(
      manifest.files[0]?.sha256,
    )

    await expect(publishLocalCandidate({ adapter, ...local })).resolves.toMatchObject({
      datasetVersion: 'valid-1',
    })
    const activeBeforeCorruption = adapter.objects.get('published/manifest.json')
    const storedParquet = adapter.objects.get('releases/valid-1/song_analysis.parquet')!
    adapter.objects.set('releases/valid-1/song_analysis.parquet', {
      ...storedParquet,
      body: new TextEncoder().encode('corrupted stored bytes'),
    })
    await expect(publishLocalCandidate({ adapter, ...local })).rejects.toThrow(
      /Uploaded object verification failed/,
    )
    expect(adapter.objects.get('published/manifest.json')).toBe(activeBeforeCorruption)
  })

  it('leaves the active pointer unchanged on upload and compare-and-swap failures', async () => {
    const firstCandidate = await candidate('prior-release')
    const adapter = new MemoryAdapter()
    await publishLocalCandidate({ adapter, ...firstCandidate })
    const activeBefore = adapter.objects.get('published/manifest.json')

    const failedCandidate = await candidate('upload-fails')
    adapter.failKey = 'releases/upload-fails/summary.json'
    await expect(publishLocalCandidate({ adapter, ...failedCandidate })).rejects.toThrow(
      /simulated network failure/,
    )
    expect(adapter.objects.get('published/manifest.json')).toBe(activeBefore)
    adapter.failKey = undefined

    const competingCandidate = await candidate('concurrent-wins')
    adapter.mutatePointerBeforeCas = true
    await expect(publishLocalCandidate({ adapter, ...competingCandidate })).rejects.toThrow(
      /compare-and-swap failed/,
    )
    expect(adapter.objects.get('published/manifest.json')?.etag).toBe('"concurrent-etag"')
    expect(adapter.objects.has('releases/prior-release/song_analysis.parquet')).toBe(true)
    expect(adapter.objects.has('releases/concurrent-wins/song_analysis.parquet')).toBe(true)
  })

  it('allows only one of two concurrent publishers to create the active pointer', async () => {
    const adapter = new MemoryAdapter()
    const first = await candidate('race-first')
    const second = await candidate('race-second')
    let reads = 0
    let releaseReaders!: () => void
    const bothReadPointer = new Promise<void>((resolve) => {
      releaseReaders = resolve
    })
    const get = adapter.get.bind(adapter)
    adapter.get = async (key) => {
      if (key === 'published/manifest.json' && reads < 2) {
        reads += 1
        if (reads === 2) releaseReaders()
        await bothReadPointer
      }
      return get(key)
    }

    const results = await Promise.allSettled([
      publishLocalCandidate({ adapter, ...first }),
      publishLocalCandidate({ adapter, ...second }),
    ])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1)
    const active = JSON.parse(
      Buffer.from(adapter.objects.get('published/manifest.json')!.body).toString(),
    )
    expect(['race-first', 'race-second']).toContain(active.datasetVersion)
  })

  it('restores a retained version after a later publication and keeps both releases available', async () => {
    const adapter = new MemoryAdapter()
    const first = await candidate('rollback-target')
    await publishLocalCandidate({ adapter, ...first })
    const second = await candidate('new-active')
    await publishLocalCandidate({ adapter, ...second })
    const current = JSON.parse(
      Buffer.from(adapter.objects.get('published/manifest.json')!.body).toString(),
    )
    expect(current.datasetVersion).toBe('new-active')
    const activeBeforeDeniedRollback = adapter.objects.get('published/manifest.json')
    const deniedRights = await candidate('denied-rollback', { denied: true })
    await expect(
      rollbackPublishedRelease({
        adapter,
        rightsRecordPath: deniedRights.rightsRecordPath,
        datasetVersion: 'rollback-target',
      }),
    ).rejects.toThrow(/rights.*not documented/)
    expect(adapter.objects.get('published/manifest.json')).toBe(activeBeforeDeniedRollback)

    const restored = await rollbackPublishedRelease({
      adapter,
      rightsRecordPath: first.rightsRecordPath,
      datasetVersion: 'rollback-target',
    })
    expect(restored.datasetVersion).toBe('rollback-target')
    const active = JSON.parse(
      Buffer.from(adapter.objects.get('published/manifest.json')!.body).toString(),
    )
    expect(active.datasetVersion).toBe('rollback-target')
    expect(adapter.objects.has('releases/rollback-target/manifest.json')).toBe(true)
    expect(adapter.objects.has('releases/rollback-target/song_analysis.parquet')).toBe(true)
    expect(adapter.objects.has('releases/new-active/manifest.json')).toBe(true)
  })
})
