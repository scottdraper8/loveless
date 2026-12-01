// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import type { SongAnalysis, Theme, ThemeScores } from './domain'
import { THEMES } from './domain'

export type YearThemeAggregate = { year: number; denominator: number } & ThemeScores

export type BootstrapInterval = {
  estimate: number
  lower: number
  upper: number
  iterations: number
}

/** Song-level prevalence: canonical songs contribute once per year. */
export function songWeighted(rows: SongAnalysis[]): YearThemeAggregate[] {
  const unique = new Map<string, SongAnalysis>()
  for (const row of rows.filter(
    (candidate) =>
      candidate.chartType === 'year-end-top-100' && candidate.classificationStatus !== 'abstained',
  )) {
    const key = `${row.year}:${row.songId}`
    const existing = unique.get(key)
    if (!existing || row.rank < existing.rank) unique.set(key, row)
  }
  return aggregate([...unique.values()], () => 1)
}

/** Exposure prevalence: each weekly appearance contributes one observation. */
export function exposureWeighted(rows: SongAnalysis[]): YearThemeAggregate[] {
  return aggregate(
    rows.filter(
      (row) => row.chartType === 'weekly-hot-100' && row.classificationStatus !== 'abstained',
    ),
    () => 1,
  )
}

function aggregate(
  rows: SongAnalysis[],
  weight: (row: SongAnalysis) => number,
): YearThemeAggregate[] {
  const totals = new Map<number, YearThemeAggregate>()
  for (const row of rows.filter((candidate) => candidate.classificationStatus !== 'abstained')) {
    const amount = weight(row)
    const current = totals.get(row.year) ?? {
      year: row.year,
      denominator: 0,
      attraction: 0,
      dysfunction: 0,
      commitment: 0,
      lust: 0,
      other: 0,
    }
    current.denominator += amount
    for (const theme of THEMES) current[theme] += scoreFor(row, theme) * amount
    totals.set(row.year, current)
  }
  return [...totals.values()]
    .sort((a, b) => a.year - b.year)
    .map((row) => ({
      ...row,
      ...Object.fromEntries(THEMES.map((theme) => [theme, row[theme] / row.denominator])),
    }))
}

function scoreFor(row: SongAnalysis, theme: Theme): number {
  return row[`theme${theme[0].toUpperCase()}${theme.slice(1)}` as keyof SongAnalysis] as number
}

/**
 * Non-parametric interval for a weighted theme score. The seeded generator
 * makes published reports reproducible while retaining a useful uncertainty
 * signal for stakeholders.
 */
export function bootstrapInterval(
  scores: readonly number[],
  options: { seed?: number; iterations?: number; alpha?: number } = {},
): BootstrapInterval {
  if (scores.length === 0) return { estimate: 0, lower: 0, upper: 0, iterations: 0 }
  const iterations = options.iterations ?? 2000
  const alpha = options.alpha ?? 0.05
  if (iterations < 100) throw new Error('Bootstrap iterations must be at least 100')
  if (alpha <= 0 || alpha >= 1) throw new Error('Bootstrap alpha must be between 0 and 1')

  const estimate = mean(scores)
  const random = seededRandom(options.seed ?? 17)
  const means = Array.from({ length: iterations }, () => {
    let total = 0
    for (let index = 0; index < scores.length; index += 1) {
      total += scores[Math.floor(random() * scores.length)]
    }
    return total / scores.length
  }).sort((a, b) => a - b)
  return {
    estimate,
    lower: quantile(means, alpha / 2),
    upper: quantile(means, 1 - alpha / 2),
    iterations,
  }
}

function mean(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function quantile(sorted: readonly number[], probability: number): number {
  const position = (sorted.length - 1) * probability
  const lower = Math.floor(position)
  const upper = Math.ceil(position)
  if (lower === upper) return sorted[lower]
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower)
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (1664525 * state + 1013904223) >>> 0
    return state / 2 ** 32
  }
}
