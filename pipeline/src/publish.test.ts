import { createHash } from 'node:crypto'
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { classifyLyrics, flattenAnalysis } from './domain'
import { syntheticAppearances } from './fixtures'
import {
  assertNoReleaseArtifactsWithoutManifest,
  buildSummaryAsset,
  publishDataset,
} from './publish'

const rows = syntheticAppearances.map((appearance) =>
  flattenAnalysis(appearance, classifyLyrics('we choose each other and stay together forever')),
)

describe('published summary asset', () => {
  it('preserves the annual song and weekly exposure estimands', async () => {
    const summary = buildSummaryAsset(rows, 'dataset-test', '2024-01-08T00:00:00.000Z')

    expect(summary.datasetVersion).toBe('dataset-test')
    expect(summary.chartTypes['year-end-top-100'].summary).toMatchObject({
      rowCount: 4,
      yearCount: 2,
    })
    expect(summary.chartTypes['year-end-top-100'].aggregates).toEqual([
      expect.objectContaining({ year: 2018, denominator: 2 }),
      expect.objectContaining({ year: 2019, denominator: 2 }),
    ])
    expect(summary.chartTypes['weekly-hot-100'].summary).toMatchObject({
      rowCount: 2,
      yearCount: 1,
    })
    expect(summary.chartTypes['weekly-hot-100'].aggregates[0]).toEqual(
      expect.objectContaining({ year: 2019, denominator: 2 }),
    )
  })
})

describe('rights-gated dataset publication', () => {
  let temporaryRoot: string

  afterEach(async () => {
    if (temporaryRoot) await rm(temporaryRoot, { recursive: true, force: true })
  })

  it('accepts a clean no-release directory and rejects orphaned public data', async () => {
    temporaryRoot = await mkdtemp(join(tmpdir(), 'loveless-no-release-'))
    const dataDirectory = join(temporaryRoot, 'data')
    await assertNoReleaseArtifactsWithoutManifest(dataDirectory)
    await mkdir(join(dataDirectory, 'releases'), { recursive: true })
    await writeFile(join(dataDirectory, 'releases', 'orphan.parquet'), 'synthetic test bytes')

    await expect(assertNoReleaseArtifactsWithoutManifest(dataDirectory)).rejects.toThrow(
      'Public data artifacts exist without an active manifest',
    )
  })

  it('leaves the active manifest and output tree untouched when source rights are denied', async () => {
    temporaryRoot = await mkdtemp(join(tmpdir(), 'loveless-rights-denied-'))
    const outputDirectory = join(temporaryRoot, 'public', 'data')
    const rightsRecordPath = join(temporaryRoot, 'rights.json')
    await writeFile(
      rightsRecordPath,
      JSON.stringify({
        schemaVersion: 1,
        sources: [{ name: 'billboard-fixture', status: 'denied', permittedUses: [] }],
      }),
    )

    await expect(
      publishDataset(rows, { outputDirectory, rightsRecordPath, datasetVersion: 'denied' }),
    ).rejects.toThrow('rights for source "billboard-fixture" are not documented')
    await expect(readFile(join(outputDirectory, 'manifest.json'), 'utf8')).rejects.toMatchObject({
      code: 'ENOENT',
    })
    await expect(access(outputDirectory)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('publishes a complete checksummed version to an isolated directory when rights are explicit', async () => {
    temporaryRoot = await mkdtemp(join(tmpdir(), 'loveless-publish-valid-'))
    const outputDirectory = join(temporaryRoot, 'public', 'data')
    const rightsRecordPath = join(temporaryRoot, 'rights.json')
    await writeFile(
      rightsRecordPath,
      JSON.stringify({
        schemaVersion: 1,
        sources: [
          {
            name: 'billboard-fixture',
            status: 'permitted',
            evidenceUrl: 'https://example.test/test-only-rights-record',
            reviewedAt: '2026-01-01T00:00:00.000Z',
            permittedUses: ['acquire', 'transform', 'analyze', 'public-distribution'],
          },
        ],
      }),
    )

    await expect(
      publishDataset(rows, { outputDirectory, rightsRecordPath, datasetVersion: '../outside' }),
    ).rejects.toThrow('safe single path segment')
    await expect(access(outputDirectory)).rejects.toMatchObject({ code: 'ENOENT' })

    const manifest = await publishDataset(rows, {
      outputDirectory,
      rightsRecordPath,
      datasetVersion: 'synthetic-test-release',
    })
    expect(manifest.rowCount).toBe(rows.length)
    for (const file of manifest.files) {
      const path = join(outputDirectory, file.path.replace(/^\/data\//, ''))
      const content = await readFile(path)
      expect(file.bytes).toBe(content.byteLength)
      expect(file.sha256).toBe(createHash('sha256').update(content).digest('hex'))
    }
    expect(JSON.parse(await readFile(join(outputDirectory, 'manifest.json'), 'utf8'))).toEqual(
      manifest,
    )
  })

  it('keeps the prior manifest active when a validated release cannot be finalized', async () => {
    temporaryRoot = await mkdtemp(join(tmpdir(), 'loveless-release-failure-'))
    const outputDirectory = join(temporaryRoot, 'public', 'data')
    await mkdir(outputDirectory, { recursive: true })
    const activeManifest = join(outputDirectory, 'manifest.json')
    const prior = '{"datasetVersion":"known-good"}\n'
    await writeFile(activeManifest, prior)
    await mkdir(join(outputDirectory, 'releases', 'occupied-version'), { recursive: true })
    const rightsRecordPath = join(temporaryRoot, 'rights.json')
    await writeFile(
      rightsRecordPath,
      JSON.stringify({
        schemaVersion: 1,
        sources: [
          {
            name: 'billboard-fixture',
            status: 'permitted',
            evidenceUrl: 'https://example.test/rights-record',
            reviewedAt: '2026-01-01T00:00:00.000Z',
            permittedUses: ['acquire', 'transform', 'analyze', 'public-distribution'],
          },
        ],
      }),
    )

    await expect(
      publishDataset(rows, {
        outputDirectory,
        rightsRecordPath,
        datasetVersion: 'occupied-version',
      }),
    ).rejects.toThrow('Dataset version already exists: occupied-version')
    expect(await readFile(activeManifest, 'utf8')).toBe(prior)
  })
})
