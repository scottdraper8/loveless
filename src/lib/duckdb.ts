// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import type { AsyncDuckDB, AsyncDuckDBConnection } from '@duckdb/duckdb-wasm'
import {
  type ChartType,
  type DatasetSnapshot,
  type DatasetSummary,
  type JudgmentStatus,
  type SongRow,
  THEMES,
  type ThemeKey,
  type ThemeShares,
  themeSuffix,
} from './data'
import { createDatasetLoader } from './dataset-loader'
import { duckDbBundle } from './duckdb-assets'
import {
  buildAggregateQuery,
  buildCoverageQuery,
  buildGenreQuery,
  buildRowsQuery,
  buildSongQuery,
  buildSummaryQuery,
  type DatasetFilters,
  datasetFile,
} from './duckdb-query'

export type { DatasetFilters } from './duckdb-query'

export type CoverageRow = { year: number; total: number; classified: number }

export class SongDataset {
  private constructor(
    private readonly db: AsyncDuckDB,
    private readonly connection: AsyncDuckDBConnection,
  ) {}

  static async open(url: string): Promise<SongDataset> {
    const duckdb = await import('@duckdb/duckdb-wasm')
    const worker = new Worker(duckDbBundle.mainWorker)
    const db = new duckdb.AsyncDuckDB(new duckdb.ConsoleLogger(), worker)
    try {
      await db.instantiate(duckDbBundle.mainModule, duckDbBundle.pthreadWorker)
      await db.registerFileURL(datasetFile, url, duckdb.DuckDBDataProtocol.HTTP, true)
    } catch (rangeReadError) {
      await db.terminate()
      throw new Error('Unable to register the Parquet dataset with byte-range reads', {
        cause: rangeReadError,
      })
    }

    try {
      return new SongDataset(db, await db.connect())
    } catch (error) {
      await db.terminate()
      throw error
    }
  }

  async query(filters: DatasetFilters): Promise<DatasetSnapshot> {
    const aggregateTable = await this.connection.query(buildAggregateQuery(filters))
    const genreTable = await this.connection.query(buildGenreQuery(filters))
    const rowsTable = await this.connection.query(buildRowsQuery(filters))
    const summaryTable = await this.connection.query(buildSummaryQuery(filters))

    return {
      aggregates: aggregateTable
        .toArray()
        .map((row) => toAggregate(row as Record<string, unknown>)),
      genres: genreTable.toArray().map((row) => String((row as Record<string, unknown>).genre)),
      rows: rowsTable.toArray().map((row) => toSongRow(row as Record<string, unknown>)),
      summary: toSummary(summaryTable.toArray()[0] as Record<string, unknown> | undefined),
    }
  }

  async queryRows(filters: DatasetFilters): Promise<SongRow[]> {
    const table = await this.connection.query(buildRowsQuery(filters))
    return table.toArray().map((row) => toSongRow(row as Record<string, unknown>))
  }

  async querySong(songId: string): Promise<SongRow | null> {
    const table = await this.connection.query(buildSongQuery(songId))
    const row = table.toArray()[0]
    return row ? toSongRow(row as Record<string, unknown>) : null
  }

  async queryCoverage(filters: DatasetFilters): Promise<Map<number, CoverageRow>> {
    const table = await this.connection.query(buildCoverageQuery(filters))
    const result = new Map<number, CoverageRow>()
    for (const row of table.toArray()) {
      const value = row as Record<string, unknown>
      result.set(Number(value.year), {
        year: Number(value.year),
        total: Number(value.total),
        classified: Number(value.classified),
      })
    }
    return result
  }

  async close(): Promise<void> {
    await this.connection.close()
    await this.db.terminate()
  }
}

const loadSongDataset = createDatasetLoader((url: string) => SongDataset.open(url))

export function getSongDataset(url: string): Promise<SongDataset> {
  return loadSongDataset(url)
}

function toThemeShares(row: Record<string, unknown>, prefix: string): ThemeShares {
  return Object.fromEntries(
    THEMES.map((theme) => [theme, Number(row[`${prefix}${themeSuffix(theme)}`] ?? 0)]),
  ) as ThemeShares
}

function toAggregate(row: Record<string, unknown>) {
  return {
    year: Number(row.year),
    classified: Number(row.classified ?? 0),
    total: Number(row.total ?? 0),
    prevalence: toThemeShares(row, 'prevalence'),
    meanProbability: toThemeShares(row, 'mean'),
  }
}

function toSummary(row: Record<string, unknown> | undefined): DatasetSummary {
  const statusCounts: Record<JudgmentStatus, number> = {
    classified: Number(row?.classifiedCount ?? 0),
    instrumental: Number(row?.instrumentalCount ?? 0),
    'no-source': Number(row?.noSourceCount ?? 0),
    'ambiguous-match': Number(row?.ambiguousMatchCount ?? 0),
    error: Number(row?.errorCount ?? 0),
  }
  return {
    rowCount: Number(row?.rowCount ?? 0),
    yearCount: Number(row?.yearCount ?? 0),
    classifiedCount: statusCounts.classified,
    statusCounts,
    matchCounts: {},
    meanWeakestProbability: Number(row?.meanWeakestProbability ?? 0),
    labelPrevalence: toThemeShares({}, ''),
  }
}

function toSongRow(row: Record<string, unknown>): SongRow {
  const labels: Record<string, boolean> = {}
  const probabilities: Record<string, number> = {}
  for (const theme of THEMES) {
    labels[`label${themeSuffix(theme)}`] = Boolean(row[`label${themeSuffix(theme)}`])
    probabilities[`prob${themeSuffix(theme)}`] = Number(row[`prob${themeSuffix(theme)}`] ?? 0)
  }
  return {
    songId: String(row.songId),
    title: String(row.title),
    artist: String(row.artist),
    genre: String(row.genre),
    year: Number(row.year),
    chartType: row.chartType as ChartType,
    chartDate: String(row.chartDate),
    rank: Number(row.rank),
    weeksOnChart: Number(row.weeksOnChart),
    songScope: String(row.songScope ?? 'uncertain'),
    tone: String(row.tone ?? 'unknown'),
    judgmentStatus: row.judgmentStatus as JudgmentStatus,
    matchQuality: String(row.matchQuality ?? 'none'),
    evidenceSource: String(row.evidenceSource ?? 'none'),
    judgmentModel: String(row.judgmentModel ?? 'none'),
    rubricVersion: String(row.rubricVersion ?? 'unknown'),
    weakestProbability: Number(row.weakestProbability ?? 0),
    provenance: String(row.provenance ?? ''),
    ...labels,
    ...probabilities,
  }
}

export type { ThemeKey }
