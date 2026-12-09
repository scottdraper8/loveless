// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { createHash, randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { DuckDBInstance } from '@duckdb/node-api'
import { type SongAnalysis, THEMES } from './domain'
import { assertQuality, type DataQualityReport } from './quality'
import {
  type DatasetManifest,
  type DatasetSummary,
  datasetSummarySchema,
  manifestSchema,
  songAnalysisSchema,
  type ThemeName,
} from './schema'
import { exposureWeighted, labelPrevalence, songWeighted } from './statistics'

export const releaseRoot = resolve('.cache/loveless-data')
export const manifestPath = join(releaseRoot, 'manifest.json')

export type PublishOptions = {
  rubricVersion: string
  judgmentModel: string
  limitations?: string[]
  datasetVersion?: string
  sourceMetadata?: DatasetManifest['sourceMetadata']
  outputDirectory?: string
}

export async function publishDataset(
  rows: SongAnalysis[],
  options: PublishOptions,
): Promise<DatasetManifest> {
  const quality = assertQuality(rows)
  if (rows.length === 0) throw new Error('Cannot publish an empty dataset')
  if (quality.classifiedCount === 0) {
    throw new Error('Cannot publish a dataset with no classified songs')
  }
  const outputDirectory = resolve(options.outputDirectory ?? releaseRoot)

  const datasetVersion =
    options.datasetVersion ?? `dataset-${hashRows(rows).slice(0, 16)}-${randomUUID()}`
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(datasetVersion)) {
    throw new Error('Dataset version must be a safe single path segment')
  }
  const generatedAt = new Date().toISOString()
  const releaseDirectory = join(outputDirectory, 'releases', datasetVersion)
  await mkdir(outputDirectory, { recursive: true })
  const temporaryDirectory = await mkdtemp(join(outputDirectory, '.song-analysis-'))
  const temporaryParquet = join(temporaryDirectory, 'song_analysis.parquet')
  const temporarySummary = join(temporaryDirectory, 'summary.json')
  const temporaryManifest = join(outputDirectory, `.manifest-${randomUUID()}.json`)
  try {
    songAnalysisSchema.array().parse(rows)
    await writeParquetFile(rows, temporaryParquet)
    const summary = buildSummaryAsset(rows, datasetVersion, generatedAt, quality, options)
    await writeFile(temporarySummary, `${JSON.stringify(summary, null, 2)}\n`, 'utf8')
    const manifest = manifestSchema.parse({
      schemaVersion: 2,
      status: 'published',
      datasetVersion,
      generatedAt,
      rowCount: rows.length,
      yearRange: quality.yearRange,
      sources: Object.keys(quality.sourceCounts).sort(),
      rubricVersion: options.rubricVersion,
      judgmentModel: options.judgmentModel,
      sourceMetadata: options.sourceMetadata,
      files: [
        {
          name: 'song_analysis.parquet',
          path: `releases/${datasetVersion}/song_analysis.parquet`,
          rows: rows.length,
          ...(await fileMetadata(temporaryParquet)),
        },
        {
          name: 'summary.json',
          path: `releases/${datasetVersion}/summary.json`,
          rows: Object.values(summary.chartTypes).reduce(
            (total, slice) => total + slice.aggregates.length,
            0,
          ),
          ...(await fileMetadata(temporarySummary)),
        },
      ],
      limitations: options.limitations ?? [
        'Chart records are source observations; songs without usable lyric evidence are recorded with an explicit judgment status.',
        'Theme labels are independent multi-label judgments; they do not sum to one.',
        'Model probabilities are per-question estimates, not calibrated song-level probabilities.',
      ],
    })
    await writeFile(temporaryManifest, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
    await mkdir(dirname(releaseDirectory), { recursive: true })
    try {
      await stat(releaseDirectory)
      throw new Error(`Dataset version already exists: ${datasetVersion}`)
    } catch (error) {
      if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') throw error
    }
    await rename(temporaryDirectory, releaseDirectory)
    await rename(temporaryManifest, join(outputDirectory, 'manifest.json'))
    return manifest
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true })
    await rm(temporaryManifest, { force: true })
  }
}

async function writeParquetFile(rows: SongAnalysis[], path: string): Promise<void> {
  const temporaryJson = `${path}.json`
  try {
    await writeFile(temporaryJson, JSON.stringify(rows), 'utf8')
    const instance = await DuckDBInstance.create(':memory:')
    const connection = await instance.connect()
    try {
      const jsonPath = temporaryJson.replaceAll("'", "''")
      const outputPath = path.replaceAll("'", "''")
      await connection.run(
        `COPY (SELECT * FROM read_json_auto('${jsonPath}')) TO '${outputPath}' (FORMAT PARQUET, COMPRESSION ZSTD)`,
      )
    } finally {
      connection.closeSync()
      await instance.closeSync()
    }
  } finally {
    await rm(temporaryJson, { force: true })
  }
}

export function buildSummaryAsset(
  rows: SongAnalysis[],
  datasetVersion: string,
  generatedAt: string,
  quality: DataQualityReport,
  options: Pick<PublishOptions, 'rubricVersion' | 'judgmentModel'>,
): DatasetSummary {
  const weekly = rows.filter((row) => row.chartType === 'weekly-hot-100')
  const annual = annualObservations(rows)
  return datasetSummarySchema.parse({
    schemaVersion: 2,
    datasetVersion,
    generatedAt,
    rubricVersion: options.rubricVersion,
    judgmentModel: options.judgmentModel,
    chartTypes: {
      'weekly-hot-100': buildSliceSummary(weekly, exposureWeighted(rows)),
      'annual-snapshot': buildSliceSummary(annual, songWeighted(rows)),
    },
  })
}

export async function readManifest(dataDirectory = releaseRoot): Promise<DatasetManifest> {
  return manifestSchema.parse(
    JSON.parse(await readFile(join(dataDirectory, 'manifest.json'), 'utf8')),
  )
}

export async function readSummary(dataDirectory = releaseRoot): Promise<DatasetSummary> {
  const manifest = await readManifest(dataDirectory)
  const summary = manifest.files.find((file) => file.name === 'summary.json')
  if (!summary) throw new Error('Manifest does not include summary.json')
  return datasetSummarySchema.parse(
    JSON.parse(await readFile(manifestFilePath(manifest, 'summary.json', dataDirectory), 'utf8')),
  )
}

export function manifestFilePath(
  manifest: DatasetManifest,
  name: string,
  dataDirectory = releaseRoot,
): string {
  const file = manifest.files.find((candidate) => candidate.name === name)
  if (!file) throw new Error(`Manifest does not include ${name}`)
  const dataRoot = resolve(dataDirectory)
  const filePath = resolve(dataRoot, file.path)
  const relativePath = relative(dataRoot, filePath)
  if (relativePath.startsWith('..') || isAbsolute(relativePath)) {
    throw new Error(`Manifest file path escapes the release directory: ${file.path}`)
  }
  return filePath
}

export async function verifyManifestFiles(
  manifest: DatasetManifest,
  dataDirectory = releaseRoot,
): Promise<void> {
  for (const file of manifest.files) {
    const filePath = manifestFilePath(manifest, file.name, dataDirectory)
    const metadata = await fileMetadata(filePath)
    if (metadata.bytes !== file.bytes || metadata.sha256 !== file.sha256) {
      throw new Error(`Manifest checksum mismatch: ${file.path}`)
    }
  }
}

/** Allows a checkout without a published dataset to validate without inventing one. */
export async function assertNoReleaseArtifactsWithoutManifest(
  dataDirectory = releaseRoot,
): Promise<void> {
  const manifestExists = await stat(join(dataDirectory, 'manifest.json'))
    .then(() => true)
    .catch((error: unknown) => {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
        return false
      }
      throw error
    })
  if (manifestExists)
    throw new Error('Cannot use the no-release check when an active manifest exists')

  const findFiles = async (directory: string): Promise<string[]> => {
    const entries = await readdir(directory, { withFileTypes: true }).catch((error: unknown) => {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
        return []
      }
      throw error
    })
    const files: string[] = []
    for (const entry of entries) {
      const path = join(directory, entry.name)
      if (entry.isDirectory()) files.push(...(await findFiles(path)))
      else files.push(path)
    }
    return files
  }

  const artifacts = await findFiles(dataDirectory)
  if (artifacts.length > 0) {
    throw new Error(`Release artifacts exist without an active manifest: ${artifacts.join(', ')}`)
  }
}

async function fileMetadata(path: string): Promise<{ bytes: number; sha256: string }> {
  const [contents, details] = await Promise.all([readFile(path), stat(path)])
  return {
    bytes: details.size,
    sha256: createHash('sha256').update(contents).digest('hex'),
  }
}

function hashRows(rows: SongAnalysis[]): string {
  return createHash('sha256').update(JSON.stringify(rows)).digest('hex')
}

function annualObservations(rows: SongAnalysis[]): SongAnalysis[] {
  const unique = new Map<string, SongAnalysis>()
  for (const row of rows.filter((candidate) => candidate.chartType === 'annual-snapshot')) {
    const key = `${row.year}:${row.songId}`
    const existing = unique.get(key)
    if (!existing || row.rank < existing.rank) unique.set(key, row)
  }
  return [...unique.values()]
}

function buildSliceSummary(
  rows: SongAnalysis[],
  aggregates: ReturnType<typeof exposureWeighted>,
) {
  const statusCounts: Record<string, number> = {
    classified: 0,
    instrumental: 0,
    'no-source': 0,
    'ambiguous-match': 0,
    error: 0,
  }
  const matchCounts: Record<string, number> = {
    exact: 0,
    'verified-search': 0,
    ambiguous: 0,
    none: 0,
  }
  let weakestTotal = 0
  let classifiedCount = 0
  for (const row of rows) {
    statusCounts[row.judgmentStatus] = (statusCounts[row.judgmentStatus] ?? 0) + 1
    matchCounts[row.matchQuality] = (matchCounts[row.matchQuality] ?? 0) + 1
    if (row.judgmentStatus === 'classified') {
      classifiedCount += 1
      weakestTotal += row.weakestProbability
    }
  }
  const prevalence = labelPrevalence(rows)
  return {
    aggregates,
    genres: [...new Set(rows.map((row) => row.genre))].sort(),
    summary: {
      rowCount: rows.length,
      yearCount: new Set(rows.map((row) => row.year)).size,
      classifiedCount,
      statusCounts,
      matchCounts,
      meanWeakestProbability: classifiedCount === 0 ? 0 : weakestTotal / classifiedCount,
      labelPrevalence: Object.fromEntries(
        THEMES.map((theme) => [theme, prevalence[theme as ThemeName]]),
      ),
    },
  }
}
