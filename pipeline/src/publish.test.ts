// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { createHash } from 'node:crypto'
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { flattenAnalysis, type SongAnalysis, unavailableJudgment } from './domain'
import { judgment, syntheticAppearances, syntheticJudgments } from './fixtures'
import {
  assertNoReleaseArtifactsWithoutManifest,
  publishDataset,
  verifyManifestFiles,
} from './publish'

const releaseOptions = {
  rubricVersion: 'rubric-test',
  judgmentModel: 'test-model',
}

const rows: SongAnalysis[] = syntheticAppearances.map((appearance) =>
  flattenAnalysis(appearance, syntheticJudgments[appearance.songId]!),
)

describe('multi-label summary asset', () => {
  it('preserves both chart bases and independent label prevalence', async () => {
    const temporaryRoot = await mkdtemp(join(tmpdir(), 'loveless-summary-'))
    try {
      const outputDirectory = join(temporaryRoot, 'release-root')
      const manifest = await publishDataset(rows, {
        ...releaseOptions,
        outputDirectory,
        datasetVersion: 'summary-test',
      })
      const summary = JSON.parse(
        await readFile(
          join(outputDirectory, `releases/${manifest.datasetVersion}/summary.json`),
          'utf8',
        ),
      )

      expect(summary.schemaVersion).toBe(2)
      expect(summary.chartTypes['annual-snapshot'].summary.rowCount).toBe(4)
      expect(summary.chartTypes['weekly-hot-100'].summary.rowCount).toBe(2)
      expect(summary.chartTypes['annual-snapshot'].aggregates).toEqual([
        expect.objectContaining({
          year: 2018,
          classified: 2,
          total: 2,
          prevalence: expect.objectContaining({ attraction: 0.5, commitment: 0.5 }),
        }),
        expect.objectContaining({ year: 2019, classified: 2, total: 2 }),
      ])
      expect(summary.chartTypes['weekly-hot-100'].aggregates).toEqual([
        expect.objectContaining({ year: 2019, classified: 2, total: 2 }),
      ])
      expect(manifest.rubricVersion).toBe('rubric-test')
      expect(manifest.judgmentModel).toBe('test-model')
    } finally {
      await rm(temporaryRoot, { recursive: true, force: true })
    }
  })
})

describe('dataset publication', () => {
  let temporaryRoot: string

  afterEach(async () => {
    if (temporaryRoot) await rm(temporaryRoot, { recursive: true, force: true })
  })

  it('rejects a chart-only candidate before creating release artifacts', async () => {
    temporaryRoot = await mkdtemp(join(tmpdir(), 'loveless-no-analysis-'))
    const outputDirectory = join(temporaryRoot, 'release-root')
    const abstained = syntheticAppearances.map((appearance) =>
      flattenAnalysis(appearance, unavailableJudgment('no-source', 'test:no-source')),
    )
    await expect(publishDataset(abstained, { ...releaseOptions, outputDirectory })).rejects.toThrow(
      'no classified songs',
    )
    await expect(access(outputDirectory)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('rejects an empty dataset', async () => {
    temporaryRoot = await mkdtemp(join(tmpdir(), 'loveless-empty-'))
    const outputDirectory = join(temporaryRoot, 'release-root')
    await expect(publishDataset([], { ...releaseOptions, outputDirectory })).rejects.toThrow(
      'Cannot publish an empty dataset',
    )
    await expect(access(outputDirectory)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('accepts a clean no-release directory and rejects orphaned release data', async () => {
    temporaryRoot = await mkdtemp(join(tmpdir(), 'loveless-no-release-'))
    const dataDirectory = join(temporaryRoot, 'data')
    await assertNoReleaseArtifactsWithoutManifest(dataDirectory)
    await mkdir(join(dataDirectory, 'releases'), { recursive: true })
    await writeFile(join(dataDirectory, 'releases', 'orphan.parquet'), 'synthetic test bytes')

    await expect(assertNoReleaseArtifactsWithoutManifest(dataDirectory)).rejects.toThrow(
      'Release artifacts exist without an active manifest',
    )
  })

  it('rejects an unsafe dataset version before writing', async () => {
    temporaryRoot = await mkdtemp(join(tmpdir(), 'loveless-version-'))
    const outputDirectory = join(temporaryRoot, 'release-root')
    await expect(
      publishDataset(rows, { ...releaseOptions, outputDirectory, datasetVersion: '../outside' }),
    ).rejects.toThrow('safe single path segment')
    await expect(access(outputDirectory)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('publishes a complete checksummed version to an isolated directory', async () => {
    temporaryRoot = await mkdtemp(join(tmpdir(), 'loveless-publish-valid-'))
    const outputDirectory = join(temporaryRoot, 'release-root')
    const manifest = await publishDataset(rows, {
      ...releaseOptions,
      outputDirectory,
      datasetVersion: 'synthetic-test-release',
    })

    expect(manifest.rowCount).toBe(rows.length)
    await verifyManifestFiles(manifest, outputDirectory)
    for (const file of manifest.files) {
      const content = await readFile(join(outputDirectory, file.path))
      expect(file.bytes).toBe(content.byteLength)
      expect(file.sha256).toBe(createHash('sha256').update(content).digest('hex'))
    }
    expect(JSON.parse(await readFile(join(outputDirectory, 'manifest.json'), 'utf8'))).toEqual(
      manifest,
    )
  })

  it('creates a new immutable release for repeated identical rows', async () => {
    temporaryRoot = await mkdtemp(join(tmpdir(), 'loveless-repeated-refresh-'))
    const outputDirectory = join(temporaryRoot, 'release-root')

    const first = await publishDataset(rows, { ...releaseOptions, outputDirectory })
    const firstParquetPath = join(
      outputDirectory,
      first.files.find((file) => file.name === 'song_analysis.parquet')!.path,
    )
    const firstParquet = await readFile(firstParquetPath)
    const second = await publishDataset(rows, { ...releaseOptions, outputDirectory })

    expect(second.datasetVersion).not.toBe(first.datasetVersion)
    expect(await readFile(firstParquetPath)).toEqual(firstParquet)
    await verifyManifestFiles(first, outputDirectory)
    await verifyManifestFiles(second, outputDirectory)
    expect(JSON.parse(await readFile(join(outputDirectory, 'manifest.json'), 'utf8'))).toEqual(
      second,
    )
  })

  it('keeps the prior manifest active when a validated release cannot be finalized', async () => {
    temporaryRoot = await mkdtemp(join(tmpdir(), 'loveless-release-failure-'))
    const outputDirectory = join(temporaryRoot, 'release-root')
    await mkdir(outputDirectory, { recursive: true })
    const activeManifest = join(outputDirectory, 'manifest.json')
    const prior = '{"datasetVersion":"known-good"}\n'
    await writeFile(activeManifest, prior)
    await mkdir(join(outputDirectory, 'releases', 'occupied-version'), { recursive: true })

    await expect(
      publishDataset(rows, {
        ...releaseOptions,
        outputDirectory,
        datasetVersion: 'occupied-version',
      }),
    ).rejects.toThrow('Dataset version already exists: occupied-version')
    expect(await readFile(activeManifest, 'utf8')).toBe(prior)
  })

  it('keeps two labels from the same song in one row', () => {
    const row = flattenAnalysis(
      syntheticAppearances[0]!,
      judgment({ attraction: 0.9, affection: 0.8 }),
    )
    expect([row.labelAttraction, row.labelAffection, row.labelConflict]).toEqual([
      true,
      true,
      false,
    ])
  })
})
