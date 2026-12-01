// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

export const themeLabels = {
  attraction: 'Falling in love',
  dysfunction: 'Breakups & dysfunction',
  commitment: 'Long-term love',
  lust: 'Lust',
  other: 'All else',
} as const

export type ThemeKey = keyof typeof themeLabels

export type ChartType = 'weekly-hot-100' | 'year-end-top-100'

export type SongRow = {
  songId: string
  title: string
  artist: string
  genre: string
  year: number
  chartType: 'weekly-hot-100' | 'year-end-top-100'
  chartDate: string
  rank: number
  weeksOnChart: number
  themeAttraction: number
  themeDysfunction: number
  themeCommitment: number
  themeLust: number
  themeOther: number
  confidence: number
  classificationVersion: string
  classificationStatus: 'baseline' | 'semantic-review' | 'abstained'
  featureMethod: string
  provenance: string
}

export type ThemeAggregate = { year: number; denominator: number } & Record<ThemeKey, number>

export type DatasetSummary = {
  rowCount: number
  yearCount: number
  averageConfidence: number
  baselineCount: number
  semanticReviewCount: number
  abstainedCount: number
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
  schemaVersion: 1
  datasetVersion: string
  generatedAt: string
  chartTypes: Record<ChartType, DatasetSliceSummary>
}

const keyForTheme: Record<ThemeKey, keyof SongRow> = {
  attraction: 'themeAttraction',
  dysfunction: 'themeDysfunction',
  commitment: 'themeCommitment',
  lust: 'themeLust',
  other: 'themeOther',
}

export function aggregateRows(rows: SongRow[]): ThemeAggregate[] {
  const byYear = new Map<number, ThemeAggregate>()
  for (const row of rows.filter((candidate) => candidate.classificationStatus !== 'abstained')) {
    const aggregate = byYear.get(row.year) ?? {
      year: row.year,
      denominator: 0,
      attraction: 0,
      dysfunction: 0,
      commitment: 0,
      lust: 0,
      other: 0,
    }
    aggregate.denominator += 1
    for (const theme of Object.keys(themeLabels) as ThemeKey[]) {
      aggregate[theme] += Number(row[keyForTheme[theme]])
    }
    byYear.set(row.year, aggregate)
  }
  return [...byYear.values()]
    .map((row) => {
      return {
        ...row,
        ...Object.fromEntries(
          (Object.keys(themeLabels) as ThemeKey[]).map((theme) => [
            theme,
            row[theme] / row.denominator,
          ]),
        ),
      }
    })
    .sort((a, b) => a.year - b.year)
}
