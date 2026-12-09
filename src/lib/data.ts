// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

export const THEMES = [
  'attraction',
  'affection',
  'commitment',
  'longing',
  'conflict',
  'breakup',
  'bereavement',
  'desire',
  'sexual-content',
  'other',
] as const

export type ThemeKey = (typeof THEMES)[number]

export const themeLabels: Record<ThemeKey, string> = {
  attraction: 'Falling for someone',
  affection: 'Affection',
  commitment: 'Commitment',
  longing: 'Longing',
  conflict: 'Conflict',
  breakup: 'Breakup',
  bereavement: 'Loss and bereavement',
  desire: 'Desire',
  'sexual-content': 'Sexual content',
  other: 'Other relationship content',
}

/** Suffix used by the dataset columns, e.g. `labelSexualContent`. */
export function themeSuffix(theme: ThemeKey): string {
  return theme
    .split('-')
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join('')
}

export type ChartType = 'weekly-hot-100' | 'annual-snapshot'

export const chartTypeLabels: Record<ChartType, string> = {
  'weekly-hot-100': 'Weekly chart appearances',
  'annual-snapshot': "Each year's final weekly chart",
}

export type JudgmentStatus =
  | 'classified'
  | 'instrumental'
  | 'no-source'
  | 'ambiguous-match'
  | 'error'

export type SongRow = {
  songId: string
  title: string
  artist: string
  genre: string
  year: number
  chartType: ChartType
  chartDate: string
  rank: number
  weeksOnChart: number
  songScope: string
  tone: string
  judgmentStatus: JudgmentStatus
  matchQuality: string
  evidenceSource: string
  judgmentModel: string
  rubricVersion: string
  weakestProbability: number
  provenance: string
} & Record<`label${string}`, boolean> &
  Record<`prob${string}`, number>

export type ThemeShares = Record<ThemeKey, number>

export type ThemeAggregate = {
  year: number
  classified: number
  total: number
  prevalence: ThemeShares
  meanProbability: ThemeShares
}

export type JudgmentStatusCounts = Record<JudgmentStatus, number>

export type DatasetSummary = {
  rowCount: number
  yearCount: number
  classifiedCount: number
  statusCounts: JudgmentStatusCounts
  matchCounts: Record<string, number>
  meanWeakestProbability: number
  labelPrevalence: ThemeShares
}

export type DatasetSnapshot = {
  aggregates: ThemeAggregate[]
  genres: string[]
  rows: SongRow[]
  summary: DatasetSummary
}

export type DatasetSliceSummary = {
  aggregates: ThemeAggregate[]
  genres: string[]
  summary: DatasetSummary
}

export type DatasetSummaryAsset = {
  schemaVersion: 2
  datasetVersion: string
  generatedAt: string
  rubricVersion: string
  judgmentModel: string
  chartTypes: Record<ChartType, DatasetSliceSummary>
}

export function labelFor(row: SongRow, theme: ThemeKey): boolean {
  return Boolean(row[`label${themeSuffix(theme)}` as keyof SongRow])
}

export function probabilityFor(row: SongRow, theme: ThemeKey): number {
  return Number(row[`prob${themeSuffix(theme)}` as keyof SongRow] ?? 0)
}

export function activeThemes(row: SongRow): ThemeKey[] {
  return row.judgmentStatus === 'classified' ? THEMES.filter((theme) => labelFor(row, theme)) : []
}

/** Percent of classified observations, with its denominator visible. */
export function share(value: number, classified: number): string {
  if (classified === 0) return 'no classified data'
  return `${(value * 100).toFixed(1)}%`
}
