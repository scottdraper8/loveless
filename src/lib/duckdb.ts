import type { AsyncDuckDB, AsyncDuckDBConnection } from '@duckdb/duckdb-wasm'
import type { DatasetSnapshot, DatasetSummary, SongRow, ThemeAggregate } from './data'
import { duckDbBundle } from './duckdb-assets'
import {
  buildAggregateQuery,
  buildCoverageQuery,
  buildGenreQuery,
  buildRowsQuery,
  buildSummaryQuery,
  type DatasetFilters,
  datasetFile,
} from './duckdb-query'

export type { DatasetFilters } from './duckdb-query'

export class SongDataset {
  private constructor(
    private readonly db: AsyncDuckDB,
    private readonly connection: AsyncDuckDBConnection,
  ) {}

  static async open(url = '/data/song_analysis.parquet'): Promise<SongDataset> {
    const duckdb = await import('@duckdb/duckdb-wasm')
    const worker = new Worker(duckDbBundle.mainWorker)
    const db = new duckdb.AsyncDuckDB(new duckdb.ConsoleLogger(), worker)
    try {
      await db.instantiate(duckDbBundle.mainModule, duckDbBundle.pthreadWorker)
      await db.registerFileURL(datasetFile, url, duckdb.DuckDBDataProtocol.HTTP, true)
    } catch (rangeReadError) {
      try {
        // Some development servers do not support HTTP range requests. The
        // buffer fallback preserves local DX while production uses range reads.
        const response = await fetch(url)
        if (!response.ok) throw new Error(`Dataset request failed: ${response.status}`)
        await db.registerFileBuffer(datasetFile, new Uint8Array(await response.arrayBuffer()))
      } catch (bufferError) {
        await db.terminate()
        throw new Error('Unable to register the Parquet dataset', {
          cause: bufferError instanceof Error ? bufferError : rangeReadError,
        })
      }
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

  async queryCoverage(filters: DatasetFilters): Promise<Map<number, number>> {
    const table = await this.connection.query(buildCoverageQuery(filters))
    const result = new Map<number, number>()
    for (const row of table.toArray()) {
      const r = row as Record<string, unknown>
      result.set(Number(r.year), Number(r.total))
    }
    return result
  }

  async close(): Promise<void> {
    await this.connection.close()
    await this.db.terminate()
  }
}

let datasetPromise: Promise<SongDataset> | undefined

export function getSongDataset(): Promise<SongDataset> {
  datasetPromise ??= SongDataset.open().catch((error: unknown) => {
    datasetPromise = undefined
    throw error
  })
  return datasetPromise
}

function toAggregate(row: Record<string, unknown>): ThemeAggregate {
  return {
    year: Number(row.year),
    denominator: Number(row.denominator),
    attraction: Number(row.attraction),
    dysfunction: Number(row.dysfunction),
    commitment: Number(row.commitment),
    lust: Number(row.lust),
    other: Number(row.other),
  }
}

function toSummary(row: Record<string, unknown> | undefined): DatasetSummary {
  return {
    rowCount: Number(row?.rowCount ?? 0),
    yearCount: Number(row?.yearCount ?? 0),
    averageConfidence: Number(row?.averageConfidence ?? 0),
    baselineCount: Number(row?.baselineCount ?? 0),
    semanticReviewCount: Number(row?.semanticReviewCount ?? 0),
    abstainedCount: Number(row?.abstainedCount ?? 0),
  }
}

function toSongRow(row: Record<string, unknown>): SongRow {
  return {
    songId: String(row.songId),
    title: String(row.title),
    artist: String(row.artist),
    genre: String(row.genre),
    year: Number(row.year),
    chartType: row.chartType as SongRow['chartType'],
    chartDate: String(row.chartDate),
    rank: Number(row.rank),
    weeksOnChart: Number(row.weeksOnChart),
    themeAttraction: Number(row.themeAttraction),
    themeDysfunction: Number(row.themeDysfunction),
    themeCommitment: Number(row.themeCommitment),
    themeLust: Number(row.themeLust),
    themeOther: Number(row.themeOther),
    confidence: Number(row.confidence),
    classificationVersion: String(row.classificationVersion),
    classificationStatus: row.classificationStatus as SongRow['classificationStatus'],
    featureMethod: String(row.featureMethod),
    provenance: String(row.provenance),
  }
}
