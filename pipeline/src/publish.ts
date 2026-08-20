import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { DuckDBInstance } from '@duckdb/node-api'
import type { SongAnalysis } from './domain'
import { assertQuality } from './quality'
import {
  type DatasetManifest,
  type DatasetSummary,
  datasetSummarySchema,
  manifestSchema,
  songAnalysisSchema,
} from './schema'
import { exposureWeighted, songWeighted, type YearThemeAggregate } from './statistics'

export const parquetPath = resolve('public/data/song_analysis.parquet')
export const manifestPath = resolve('public/data/manifest.json')
export const summaryPath = resolve('public/data/summary.json')

export async function writeParquet(rows: SongAnalysis[]): Promise<void> {
  await mkdir(dirname(parquetPath), { recursive: true })
  songAnalysisSchema.array().parse(rows)
  const temporaryDirectory = await mkdtemp(join(dirname(parquetPath), '.song-analysis-'))
  const temporaryJson = join(temporaryDirectory, 'song_analysis.json')
  const temporaryParquet = join(temporaryDirectory, 'song_analysis.parquet')

  try {
    await writeFile(temporaryJson, JSON.stringify(rows), 'utf8')
    const instance = await DuckDBInstance.create(':memory:')
    const connection = await instance.connect()
    try {
      const jsonPath = temporaryJson.replaceAll("'", "''")
      const outputPath = temporaryParquet.replaceAll("'", "''")
      await connection.run(
        `COPY (SELECT * FROM read_json_auto('${jsonPath}')) TO '${outputPath}' (FORMAT PARQUET, COMPRESSION ZSTD)`,
      )
    } finally {
      connection.closeSync()
      await instance.closeSync()
    }
    await rename(temporaryParquet, parquetPath)
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true })
  }
}

export async function writeManifest(
  rows: SongAnalysis[],
  options: {
    limitations?: string[]
    datasetVersion?: string
    status?: 'fixture' | 'published'
    sourceMetadata?: DatasetManifest['sourceMetadata']
  } = {},
): Promise<DatasetManifest> {
  const quality = assertQuality(rows)
  const datasetVersion = options.datasetVersion ?? `dataset-${hashRows(rows).slice(0, 16)}`
  const generatedAt = new Date().toISOString()
  const summary = await writeSummary(rows, datasetVersion, generatedAt)
  const file = await fileMetadata(parquetPath)
  const summaryFile = await fileMetadata(summaryPath)
  const manifest = manifestSchema.parse({
    schemaVersion: 1,
    status: options.status ?? 'fixture',
    datasetVersion,
    generatedAt,
    rowCount: rows.length,
    yearRange: quality.yearRange,
    sources: Object.keys(quality.sourceCounts).sort(),
    sourceMetadata: options.sourceMetadata,
    files: [
      {
        name: 'song_analysis.parquet',
        path: '/data/song_analysis.parquet',
        rows: rows.length,
        ...file,
      },
      {
        name: 'summary.json',
        path: '/data/summary.json',
        rows: Object.values(summary.chartTypes).reduce(
          (total, slice) => total + slice.aggregates.length,
          0,
        ),
        ...summaryFile,
      },
    ],
    limitations: options.limitations ?? [
      'Fixture data only; Billboard and lyric adapters are not connected yet.',
      'Theme scores are a deterministic lexical baseline, not human-validated semantic labels.',
    ],
  })
  const temporaryDirectory = await mkdtemp(join(dirname(manifestPath), '.song-analysis-'))
  const temporaryManifest = join(temporaryDirectory, 'manifest.json')
  try {
    await writeFile(temporaryManifest, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
    await rename(temporaryManifest, manifestPath)
    return manifest
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true })
  }
}

export async function writeSummary(
  rows: SongAnalysis[],
  datasetVersion: string,
  generatedAt = new Date().toISOString(),
): Promise<DatasetSummary> {
  const summary = buildSummaryAsset(rows, datasetVersion, generatedAt)
  await mkdir(dirname(summaryPath), { recursive: true })
  const temporaryDirectory = await mkdtemp(join(dirname(summaryPath), '.song-analysis-'))
  const temporarySummary = join(temporaryDirectory, 'summary.json')
  try {
    await writeFile(temporarySummary, `${JSON.stringify(summary, null, 2)}\n`, 'utf8')
    await rename(temporarySummary, summaryPath)
    return summary
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true })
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

export async function readManifest(): Promise<DatasetManifest> {
  return manifestSchema.parse(JSON.parse(await readFile(manifestPath, 'utf8')))
}

export async function readSummary(): Promise<DatasetSummary> {
  return datasetSummarySchema.parse(JSON.parse(await readFile(summaryPath, 'utf8')))
}

export async function verifyManifestFiles(manifest: DatasetManifest): Promise<void> {
  for (const file of manifest.files) {
    const publicRoot = resolve('public')
    const filePath = resolve(publicRoot, `.${file.path}`)
    const relativePath = relative(publicRoot, filePath)
    if (relativePath.startsWith('..') || isAbsolute(relativePath)) {
      throw new Error(`Manifest file path escapes the public asset directory: ${file.path}`)
    }
    const metadata = await fileMetadata(filePath)
    if (metadata.bytes !== file.bytes || metadata.sha256 !== file.sha256) {
      throw new Error(`Manifest checksum mismatch: ${file.path}`)
    }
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
