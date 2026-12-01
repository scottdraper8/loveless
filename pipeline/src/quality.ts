// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import type { SongAnalysis } from './domain'
import { songAnalysisSchema } from './schema'

export type DataQualityReport = {
  rowCount: number
  yearRange: [number, number] | []
  sourceCounts: Record<string, number>
  classificationCounts: Record<SongAnalysis['classificationStatus'], number>
  abstainedRate: number
}

/**
 * Enforces invariants that are not expressible in a row-level schema. These
 * checks protect the published aggregate from silent source duplication and
 * chart metadata drift.
 */
export function assertQuality(rows: readonly SongAnalysis[]): DataQualityReport {
  songAnalysisSchema.array().parse(rows)

  const errors: string[] = []
  const positions = new Set<string>()
  const sourceCounts: Record<string, number> = {}
  const classificationCounts: DataQualityReport['classificationCounts'] = {
    baseline: 0,
    'semantic-review': 0,
    abstained: 0,
  }

  for (const row of rows) {
    const position = `${row.source}:${row.chartType}:${row.chartDate}:${row.rank}`
    if (positions.has(position)) errors.push(`Duplicate chart position: ${position}`)
    positions.add(position)

    if (row.year !== Number(row.chartDate.slice(0, 4))) {
      errors.push(`Chart year does not match chart date: ${row.songId}`)
    }
    if (row.rank > 100) errors.push(`Chart rank exceeds Top 100: ${row.songId}`)

    sourceCounts[row.source] = (sourceCounts[row.source] ?? 0) + 1
    classificationCounts[row.classificationStatus] += 1
  }

  if (errors.length > 0) {
    throw new Error(`Data quality validation failed:\n${errors.join('\n')}`)
  }

  const years = [...new Set(rows.map((row) => row.year))].sort((a, b) => a - b)
  return {
    rowCount: rows.length,
    yearRange: years.length > 0 ? [years[0], years.at(-1)!] : [],
    sourceCounts,
    classificationCounts,
    abstainedRate: rows.length === 0 ? 0 : classificationCounts.abstained / rows.length,
  }
}
