// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { type SongAnalysis, THEMES } from './domain'
import {
  type JudgmentStatus,
  type MatchQuality,
  songAnalysisSchema,
  type ThemeName,
} from './schema'

export type DataQualityReport = {
  rowCount: number
  yearRange: [number, number] | []
  sourceCounts: Record<string, number>
  statusCounts: Record<JudgmentStatus, number>
  matchCounts: Record<MatchQuality, number>
  classifiedCount: number
  classifiedRate: number
  labelPrevalence: Record<ThemeName, number>
}

/**
 * Enforces invariants that are not expressible in a row-level schema: chart
 * position uniqueness, chart metadata consistency, and an internally consistent
 * judgment contract.
 */
export function assertQuality(rows: readonly SongAnalysis[]): DataQualityReport {
  songAnalysisSchema.array().parse(rows)

  const errors: string[] = []
  const positions = new Set<string>()
  const sourceCounts: Record<string, number> = {}
  const statusCounts: Record<JudgmentStatus, number> = {
    classified: 0,
    instrumental: 0,
    'no-source': 0,
    'ambiguous-match': 0,
    error: 0,
  }
  const matchCounts: Record<MatchQuality, number> = {
    exact: 0,
    'verified-search': 0,
    ambiguous: 0,
    none: 0,
  }
  const labelCounts = Object.fromEntries(THEMES.map((theme) => [theme, 0])) as Record<
    ThemeName,
    number
  >

  for (const row of rows) {
    const position = `${row.source}:${row.chartType}:${row.chartDate}:${row.rank}`
    if (positions.has(position)) errors.push(`Duplicate chart position: ${position}`)
    positions.add(position)

    if (row.year !== Number(row.chartDate.slice(0, 4))) {
      errors.push(`Chart year does not match chart date: ${row.songId}`)
    }
    if (row.rank > 100) errors.push(`Chart rank exceeds Top 100: ${row.songId}`)

    if (row.judgmentStatus === 'classified') {
      if (row.matchQuality === 'none') {
        errors.push(`Classified row without matched evidence: ${row.songId}`)
      }
      for (const theme of THEMES) {
        if (row[`label${suffix(theme)}` as keyof SongAnalysis] as boolean) labelCounts[theme] += 1
      }
    }

    sourceCounts[row.source] = (sourceCounts[row.source] ?? 0) + 1
    statusCounts[row.judgmentStatus] += 1
    matchCounts[row.matchQuality] += 1
  }

  if (errors.length > 0) {
    throw new Error(`Data quality validation failed:\n${errors.join('\n')}`)
  }

  const years = [...new Set(rows.map((row) => row.year))].sort((a, b) => a - b)
  const classifiedCount = statusCounts.classified
  return {
    rowCount: rows.length,
    yearRange: years.length > 0 ? [years[0]!, years.at(-1)!] : [],
    sourceCounts,
    statusCounts,
    matchCounts,
    classifiedCount,
    classifiedRate: rows.length === 0 ? 0 : classifiedCount / rows.length,
    labelPrevalence: Object.fromEntries(
      THEMES.map((theme) => [
        theme,
        classifiedCount === 0 ? 0 : labelCounts[theme] / classifiedCount,
      ]),
    ) as Record<ThemeName, number>,
  }
}

function suffix(theme: ThemeName): string {
  return theme
    .split('-')
    .map((part) => `${part[0]?.toUpperCase() ?? ''}${part.slice(1)}`)
    .join('')
}
