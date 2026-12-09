// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { THEMES, type ThemeKey, themeSuffix } from './data'

export type DatasetFilters = {
  chartType: 'weekly-hot-100' | 'annual-snapshot'
  genre: string
  yearMin?: number
  yearMax?: number
  theme?: string
  songId?: string
}

export const datasetFile = 'song_analysis.parquet'

export function buildAggregateQuery(filters: DatasetFilters, file = datasetFile): string {
  const classified = "judgmentStatus = 'classified'"
  const columns = [
    'year',
    `SUM(CASE WHEN ${classified} THEN 1 ELSE 0 END) AS classified`,
    'COUNT(*) AS total',
    ...THEMES.map(
      (theme) =>
        `SUM(CASE WHEN ${classified} AND label${themeSuffix(theme)} THEN 1 ELSE 0 END)::DOUBLE / NULLIF(SUM(CASE WHEN ${classified} THEN 1 ELSE 0 END), 0) AS ${sqlName(theme)}`,
    ),
    ...THEMES.map(
      (theme) =>
        `AVG(CASE WHEN ${classified} THEN prob${themeSuffix(theme)} END) AS mean${themeSuffix(theme)}`,
    ),
  ]
  return `
    SELECT
      ${columns.join(',\n      ')}
    FROM ${fileReference(file)}
    WHERE ${whereClause(filters)}
    GROUP BY year
    ORDER BY year ASC
  `
}

export function buildGenreQuery(filters: DatasetFilters, file = datasetFile): string {
  return `
    SELECT DISTINCT genre
    FROM ${fileReference(file)}
    WHERE chartType = '${escapeSql(filters.chartType)}'
    ORDER BY genre ASC
  `
}

export function buildRowsQuery(filters: DatasetFilters, file = datasetFile, limit = 25): string {
  const themeClause = filters.theme
    ? ` AND judgmentStatus = 'classified' AND label${themeSuffix(assertTheme(filters.theme))} = true`
    : ''
  return `
    WITH observations AS (
      SELECT * FROM ${fileReference(file)}
      WHERE ${whereClause(filters)}${themeClause}
    ), ranked AS (
      SELECT *, ROW_NUMBER() OVER (PARTITION BY songId ORDER BY rank ASC) AS dedup
      FROM observations
    )
    SELECT * FROM ranked
    WHERE dedup = 1
    ORDER BY rank ASC, year DESC
    LIMIT ${Math.max(1, Math.floor(limit))}
  `
}

export function buildSongQuery(songId: string, file = datasetFile): string {
  return `
    SELECT * FROM ${fileReference(file)}
    WHERE songId = '${escapeSql(songId)}'
    ORDER BY CASE WHEN chartType = 'annual-snapshot' THEN 0 ELSE 1 END, year DESC, rank ASC
    LIMIT 1
  `
}

export function buildSummaryQuery(filters: DatasetFilters, file = datasetFile): string {
  return `
    WITH observations AS (
      SELECT * FROM ${fileReference(file)}
      WHERE ${whereClause(filters)}
    )
    SELECT
      COUNT(*) AS rowCount,
      COUNT(DISTINCT year) AS yearCount,
      SUM(CASE WHEN judgmentStatus = 'classified' THEN 1 ELSE 0 END) AS classifiedCount,
      SUM(CASE WHEN judgmentStatus = 'instrumental' THEN 1 ELSE 0 END) AS instrumentalCount,
      SUM(CASE WHEN judgmentStatus = 'no-source' THEN 1 ELSE 0 END) AS noSourceCount,
      SUM(CASE WHEN judgmentStatus = 'ambiguous-match' THEN 1 ELSE 0 END) AS ambiguousMatchCount,
      SUM(CASE WHEN judgmentStatus = 'error' THEN 1 ELSE 0 END) AS errorCount,
      AVG(CASE WHEN judgmentStatus = 'classified' THEN weakestProbability END) AS meanWeakestProbability
    FROM observations
  `
}

export function buildCoverageQuery(filters: DatasetFilters, file = datasetFile): string {
  return `
    SELECT
      year,
      COUNT(*) AS total,
      SUM(CASE WHEN judgmentStatus = 'classified' THEN 1 ELSE 0 END) AS classified
    FROM ${fileReference(file)}
    WHERE ${whereClause(filters)}
    GROUP BY year
    ORDER BY year ASC
  `
}

function whereClause(filters: DatasetFilters): string {
  const parts = [`chartType = '${escapeSql(filters.chartType)}'`]
  if (filters.genre !== 'all') parts.push(`genre = '${escapeSql(filters.genre)}'`)
  if (filters.yearMin != null) parts.push(`year >= ${Math.floor(filters.yearMin)}`)
  if (filters.yearMax != null) parts.push(`year <= ${Math.floor(filters.yearMax)}`)
  if (filters.songId) parts.push(`songId = '${escapeSql(filters.songId)}'`)
  return parts.join(' AND ')
}

function assertTheme(theme: string): ThemeKey {
  const match = THEMES.find((candidate) => candidate === theme)
  if (!match) throw new Error(`Unknown theme filter: ${theme}`)
  return match
}

function sqlName(theme: ThemeKey): string {
  return `prevalence${themeSuffix(theme)}`
}

function fileReference(file: string): string {
  return `read_parquet('${escapeSql(file)}')`
}

function escapeSql(value: string): string {
  return value.replaceAll("'", "''")
}
