// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

export type DatasetFilters = {
  chartType: 'weekly-hot-100' | 'year-end-top-100'
  genre: string
  yearMin?: number
  yearMax?: number
}

export const datasetFile = 'song_analysis.parquet'

export function buildAggregateQuery(filters: DatasetFilters, file = datasetFile): string {
  return `${observationsQuery(filters, file, false)}
    SELECT
      year,
      COUNT(*) AS denominator,
      SUM(themeAttraction) / COUNT(*) AS attraction,
      SUM(themeDysfunction) / COUNT(*) AS dysfunction,
      SUM(themeCommitment) / COUNT(*) AS commitment,
      SUM(themeLust) / COUNT(*) AS lust,
      SUM(themeOther) / COUNT(*) AS other
    FROM observations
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

export function buildRowsQuery(filters: DatasetFilters, file = datasetFile): string {
  return `${observationsQuery(filters, file)}
    SELECT * FROM (
      SELECT *, ROW_NUMBER() OVER (PARTITION BY songId ORDER BY rank ASC) AS dedup
      FROM observations
    ) WHERE dedup = 1
    ORDER BY rank ASC, year DESC
    LIMIT 12
  `
}

export function buildSummaryQuery(filters: DatasetFilters, file = datasetFile): string {
  return `${observationsQuery(filters, file)}
    SELECT
      COUNT(*) AS rowCount,
      COUNT(DISTINCT year) AS yearCount,
      AVG(confidence) AS averageConfidence,
      SUM(CASE WHEN classificationStatus = 'baseline' THEN 1 ELSE 0 END) AS baselineCount,
      SUM(CASE WHEN classificationStatus = 'semantic-review' THEN 1 ELSE 0 END) AS semanticReviewCount,
      SUM(CASE WHEN classificationStatus = 'abstained' THEN 1 ELSE 0 END) AS abstainedCount
    FROM observations
  `
}

export function buildCoverageQuery(filters: DatasetFilters, file = datasetFile): string {
  const totalExpression =
    filters.chartType === 'weekly-hot-100' ? 'COUNT(*)' : 'COUNT(DISTINCT songId)'
  return `
    SELECT year, ${totalExpression} AS total
    FROM ${fileReference(file)}
    WHERE ${whereClause(filters)}
    GROUP BY year
    ORDER BY year ASC
  `
}

function observationsQuery(
  filters: DatasetFilters,
  file: string,
  includeAbstentions = true,
): string {
  const evidenceClause = includeAbstentions ? '' : " AND classificationStatus <> 'abstained'"
  return `
    WITH ranked AS (
      SELECT
        *,
        ROW_NUMBER() OVER (
          PARTITION BY year, songId
          ORDER BY rank ASC, chartDate ASC
        ) AS song_rank
      FROM ${fileReference(file)}
      WHERE ${whereClause(filters)}${evidenceClause}
    ), observations AS (
      SELECT *
      FROM ranked
      WHERE chartType = 'weekly-hot-100' OR song_rank = 1
    )
  `
}

function whereClause(filters: DatasetFilters): string {
  const parts = [`chartType = '${escapeSql(filters.chartType)}'`]
  if (filters.genre !== 'all') parts.push(`genre = '${escapeSql(filters.genre)}'`)
  if (filters.yearMin != null) parts.push(`year >= ${Math.floor(filters.yearMin)}`)
  if (filters.yearMax != null) parts.push(`year <= ${Math.floor(filters.yearMax)}`)
  return parts.join(' AND ')
}

function fileReference(file: string): string {
  return `read_parquet('${escapeSql(file)}')`
}

function escapeSql(value: string): string {
  return value.replaceAll("'", "''")
}
