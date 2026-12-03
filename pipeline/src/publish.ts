// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { createHash, randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { DuckDBInstance } from '@duckdb/node-api'
import type { SongAnalysis } from './domain'
import { assertQuality } from './quality'
import { assertPublicationRights } from './rights'
import {
  type DatasetManifest,
  type DatasetSummary,
  datasetSummarySchema,
  manifestSchema,
  songAnalysisSchema,
} from './schema'
import { exposureWeighted, songWeighted, type YearThemeAggregate } from './statistics'

export const releaseRoot = resolve('.cache/loveless-data')
export const manifestPath = join(releaseRoot, 'manifest.json')

export async function publishDataset(
  rows: SongAnalysis[],
  options: {
    limitations?: string[]
    datasetVersion?: string
    sourceMetadata?: DatasetManifest['sourceMetadata']
    outputDirectory?: string
    rightsRecordPath?: string
  } = {},
): Promise<DatasetManifest> {
  const quality = assertQuality(rows)
  if (rows.length === 0) throw new Error('Cannot publish an empty dataset')
  if (
    quality.classificationCounts.baseline + quality.classificationCounts['semantic-review'] ===
    0
  ) {
    throw new Error('Cannot publish a dataset with no classified songs')
  }
  const outputDirectory = resolve(options.outputDirectory ?? releaseRoot)
  await assertPublicationRights(Object.keys(quality.sourceCounts), options.rightsRecordPath)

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
    const summary = buildSummaryAsset(rows, datasetVersion, generatedAt)
    await writeFile(temporarySummary, `${JSON.stringify(summary, null, 2)}\n`, 'utf8')
    const manifest = manifestSchema.parse({
      schemaVersion: 1,
      status: 'published',
      datasetVersion,
      generatedAt,
      rowCount: rows.length,
      yearRange: quality.yearRange,
      sources: Object.keys(quality.sourceCounts).sort(),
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
        'Chart records are source observations; songs without usable analysis evidence are explicit abstentions.',
        'Lexical baseline scores are not human-validated semantic labels or calibrated probabilities.',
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
): DatasetSummary {
  return datasetSummarySchema.parse({
    schemaVersion: 1,
    datasetVersion,
    generatedAt,
    chartTypes: {
      'weekly-hot-100': buildSliceSummary(
        rows.filter((row) => row.chartType === 'weekly-hot-100'),
        exposureWeighted(rows),
      ),
      'year-end-top-100': buildSliceSummary(annualObservations(rows), songWeighted(rows)),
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

/** Allows a clean rights-closed checkout to validate without inventing a dataset. */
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
  for (const row of rows.filter((candidate) => candidate.chartType === 'year-end-top-100')) {
    const key = `${row.year}:${row.songId}`
    const existing = unique.get(key)
    if (!existing || row.rank < existing.rank) unique.set(key, row)
  }
  return [...unique.values()]
}

function buildSliceSummary(rows: SongAnalysis[], aggregates: YearThemeAggregate[]) {
  const classificationCounts = {
    baseline: 0,
    'semantic-review': 0,
    abstained: 0,
  }
  for (const row of rows) classificationCounts[row.classificationStatus] += 1
  const years = new Set(rows.map((row) => row.year))
  return {
    aggregates,
    genres: [...new Set(rows.map((row) => row.genre))].sort(),
    summary: {
      rowCount: rows.length,
      yearCount: years.size,
      averageConfidence:
        rows.length === 0
          ? 0
          : rows.reduce((total, row) => total + row.confidence, 0) / rows.length,
      baselineCount: classificationCounts.baseline,
      semanticReviewCount: classificationCounts['semantic-review'],
      abstainedCount: classificationCounts.abstained,
    },
  }
}
