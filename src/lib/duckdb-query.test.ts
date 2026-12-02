// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DuckDBInstance } from '@duckdb/node-api'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildAggregateQuery,
  buildCoverageQuery,
  buildGenreQuery,
  buildRowsQuery,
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

describe('DuckDB dashboard queries', () => {
  it('escapes URL-backed genre filters before they enter SQL', () => {
    expect(
      buildSummaryQuery({ chartType: 'year-end-top-100', genre: "rock' OR 1=1 --" }),
    ).toContain("genre = 'rock'' OR 1=1 --'")
  })

  it('runs the real annual and weekly estimands against Parquet', async () => {
    const directory = await mkdtemp(join(process.cwd(), '.duckdb-query-test-'))
    temporaryDirectories.push(directory)
    const jsonPath = join(directory, 'rows.json')
    const parquetPath = join(directory, 'rows.parquet')
    await writeFile(
      jsonPath,
      JSON.stringify([
        row({ songId: 'repeat', rank: 8, themeAttraction: 0.2, themeCommitment: 0.8 }),
        row({ songId: 'repeat', rank: 2, themeAttraction: 0.8, themeCommitment: 0.2 }),
        row({ songId: 'other', rank: 3, themeDysfunction: 1, themeCommitment: 0 }),
        row({
          songId: 'abstained',
          rank: 4,
          themeOther: 1,
          confidence: 0.25,
          classificationStatus: 'abstained',
        }),
        row({
          songId: 'repeat',
          chartType: 'weekly-hot-100',
          chartDate: '2020-01-04',
          rank: 1,
          themeAttraction: 0.2,
          themeCommitment: 0.8,
        }),
        row({
          songId: 'repeat',
          chartType: 'weekly-hot-100',
          chartDate: '2020-01-11',
          rank: 2,
          themeAttraction: 0.8,
          themeCommitment: 0.2,
        }),
      ]),
      'utf8',
    )
    const instance = await DuckDBInstance.create(':memory:')
    const connection = await instance.connect()
    try {
      await connection.run(
        `COPY (SELECT * FROM read_json_auto('${jsonPath.replaceAll("'", "''")}')) TO '${parquetPath.replaceAll("'", "''")}' (FORMAT PARQUET)`,
      )

      const annual = await connection.runAndReadAll(
        buildAggregateQuery({ chartType: 'year-end-top-100', genre: 'all' }, parquetPath),
      )
      await annual.readAll()
      expect(annual.getRowObjectsJS()).toEqual([
        expect.objectContaining({ year: 2020n, denominator: 2n, attraction: 0.4 }),
      ])

      const weekly = await connection.runAndReadAll(
        buildAggregateQuery({ chartType: 'weekly-hot-100', genre: 'all' }, parquetPath),
      )
      await weekly.readAll()
      expect(weekly.getRowObjectsJS()).toEqual([
        expect.objectContaining({ year: 2020n, denominator: 2n, attraction: 0.5 }),
      ])

      const weeklyCoverage = await connection.runAndReadAll(
        buildCoverageQuery({ chartType: 'weekly-hot-100', genre: 'all' }, parquetPath),
      )
      await weeklyCoverage.readAll()
      expect(weeklyCoverage.getRowObjectsJS()).toEqual([
        expect.objectContaining({ year: 2020n, total: 2n }),
      ])

      const annualCoverage = await connection.runAndReadAll(
        buildCoverageQuery({ chartType: 'year-end-top-100', genre: 'all' }, parquetPath),
      )
      await annualCoverage.readAll()
      expect(annualCoverage.getRowObjectsJS()).toEqual([
        expect.objectContaining({ year: 2020n, total: 3n }),
      ])

      const genres = await connection.runAndReadAll(
        buildGenreQuery({ chartType: 'year-end-top-100', genre: 'all' }, parquetPath),
      )
      await genres.readAll()
      expect(genres.getRowObjectsJS()).toEqual([{ genre: 'pop' }])

      const rows = await connection.runAndReadAll(
        buildRowsQuery({ chartType: 'year-end-top-100', genre: 'all' }, parquetPath),
      )
      await rows.readAll()
      expect(rows.getRowObjectsJS()).toHaveLength(3)

      const summary = await connection.runAndReadAll(
        buildSummaryQuery({ chartType: 'year-end-top-100', genre: 'all' }, parquetPath),
      )
      await summary.readAll()
      expect(summary.getRowObjectsJS()[0]).toEqual(
        expect.objectContaining({ rowCount: 3n, baselineCount: 2n, abstainedCount: 1n }),
      )
    } finally {
      connection.closeSync()
      await instance.closeSync()
    }
  })
})

function row(
  overrides: Partial<{
    songId: string
    chartType: 'weekly-hot-100' | 'year-end-top-100'
    chartDate: string
    rank: number
    themeAttraction: number
    themeDysfunction: number
    themeCommitment: number
    themeOther: number
    confidence: number
    classificationStatus: 'baseline' | 'abstained'
  }> = {},
) {
  return {
    source: 'test',
    chartType: 'year-end-top-100' as const,
    chartDate: '2020-12-31',
    year: 2020,
    rank: 1,
    weeksOnChart: 4,
    songId: 'default',
    title: 'A Song',
    artist: 'An Artist',
    genre: 'pop',
    themeAttraction: 0,
    themeDysfunction: 0,
    themeCommitment: 0,
    themeLust: 0,
    themeOther: 0,
    confidence: 0.8,
    classificationVersion: 'test-v1',
    classificationStatus: 'baseline',
    featureMethod: 'test',
    provenance: 'test',
    ...overrides,
  }
}
