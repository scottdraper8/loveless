// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DuckDBInstance } from '@duckdb/node-api'
import { afterEach, describe, expect, it } from 'vitest'
import { flattenAnalysis, type SongAnalysis, unavailableJudgment } from '../../pipeline/src/domain'
import { judgment } from '../../pipeline/src/fixtures'
import {
  buildAggregateQuery,
  buildCoverageQuery,
  buildGenreQuery,
  buildRowsQuery,
  buildSongQuery,
  buildSummaryQuery,
} from './duckdb-query'

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  )
})

const appearance = (songId: string, overrides: Record<string, unknown> = {}) => ({
  source: 'test',
  chartType: 'annual-snapshot' as const,
  chartDate: '2020-12-26',
  year: 2020,
  rank: 1,
  weeksOnChart: 4,
  songId,
  title: `Song ${songId}`,
  artist: 'An Artist',
  genre: 'pop',
  ...overrides,
})

const rows: SongAnalysis[] = [
  flattenAnalysis(appearance('attraction', { rank: 2 }), judgment({ attraction: 0.9 })),
  flattenAnalysis(appearance('conflict', { rank: 3 }), judgment({ conflict: 0.8 })),
  flattenAnalysis(
    appearance('missing', { rank: 4 }),
    unavailableJudgment('no-source', 'test:no-source'),
  ),
  flattenAnalysis(
    appearance('attraction', {
      chartType: 'weekly-hot-100',
      chartDate: '2020-01-04',
      rank: 1,
    }),
    judgment({ attraction: 0.9 }),
  ),
  flattenAnalysis(
    appearance('attraction', {
      chartType: 'weekly-hot-100',
      chartDate: '2020-01-11',
      rank: 2,
    }),
    judgment({ attraction: 0.9 }),
  ),
]

describe('DuckDB dashboard queries', () => {
  it('escapes URL-backed genre filters before they enter SQL', () => {
    expect(buildSummaryQuery({ chartType: 'annual-snapshot', genre: "rock' OR 1=1 --" })).toContain(
      "genre = 'rock'' OR 1=1 --'",
    )
  })

  it('rejects an unknown theme filter instead of reaching SQL', () => {
    expect(() =>
      buildRowsQuery({ chartType: 'annual-snapshot', genre: 'all', theme: 'not-a-theme' }),
    ).toThrow('Unknown theme filter')
  })

  it('runs the multi-label aggregate, coverage, rows and song queries against Parquet', async () => {
    const directory = await mkdtemp(join(process.cwd(), '.duckdb-query-test-'))
    temporaryDirectories.push(directory)
    const jsonPath = join(directory, 'rows.json')
    const parquetPath = join(directory, 'rows.parquet')
    await writeFile(jsonPath, JSON.stringify(rows), 'utf8')
    const instance = await DuckDBInstance.create(':memory:')
    const connection = await instance.connect()
    try {
      await connection.run(
        `COPY (SELECT * FROM read_json_auto('${jsonPath.replaceAll("'", "''")}')) TO '${parquetPath.replaceAll("'", "''")}' (FORMAT PARQUET)`,
      )

      const annual = await connection.runAndReadAll(
        buildAggregateQuery({ chartType: 'annual-snapshot', genre: 'all' }, parquetPath),
      )
      await annual.readAll()
      expect(annual.getRowObjectsJS()).toEqual([
        expect.objectContaining({
          year: 2020n,
          classified: 2n,
          total: 3n,
          prevalenceAttraction: 0.5,
          prevalenceConflict: 0.5,
          prevalenceCommitment: 0,
        }),
      ])

      const weekly = await connection.runAndReadAll(
        buildAggregateQuery({ chartType: 'weekly-hot-100', genre: 'all' }, parquetPath),
      )
      await weekly.readAll()
      expect(weekly.getRowObjectsJS()).toEqual([
        expect.objectContaining({ classified: 2n, total: 2n, prevalenceAttraction: 1 }),
      ])

      const coverage = await connection.runAndReadAll(
        buildCoverageQuery({ chartType: 'annual-snapshot', genre: 'all' }, parquetPath),
      )
      await coverage.readAll()
      expect(coverage.getRowObjectsJS()).toEqual([{ year: 2020n, total: 3n, classified: 2n }])

      const genres = await connection.runAndReadAll(
        buildGenreQuery({ chartType: 'annual-snapshot', genre: 'all' }, parquetPath),
      )
      await genres.readAll()
      expect(genres.getRowObjectsJS()).toEqual([{ genre: 'pop' }])

      const filteredRows = await connection.runAndReadAll(
        buildRowsQuery(
          { chartType: 'annual-snapshot', genre: 'all', theme: 'conflict' },
          parquetPath,
        ),
      )
      await filteredRows.readAll()
      expect(filteredRows.getRowObjectsJS().map((row) => row.songId)).toEqual(['conflict'])

      const allRows = await connection.runAndReadAll(
        buildRowsQuery({ chartType: 'annual-snapshot', genre: 'all' }, parquetPath),
      )
      await allRows.readAll()
      expect(allRows.getRowObjectsJS()).toHaveLength(3)

      const summary = await connection.runAndReadAll(
        buildSummaryQuery({ chartType: 'annual-snapshot', genre: 'all' }, parquetPath),
      )
      await summary.readAll()
      expect(summary.getRowObjectsJS()[0]).toEqual(
        expect.objectContaining({ rowCount: 3n, classifiedCount: 2n, noSourceCount: 1n }),
      )

      const song = await connection.runAndReadAll(buildSongQuery('attraction', parquetPath))
      await song.readAll()
      expect(song.getRowObjectsJS()[0]).toEqual(
        expect.objectContaining({ songId: 'attraction', chartType: 'annual-snapshot', rank: 2n }),
      )
    } finally {
      connection.closeSync()
      await instance.closeSync()
    }
  })
})
