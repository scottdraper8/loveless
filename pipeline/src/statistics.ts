// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { labelKey, probabilityKey, type SongAnalysis, THEMES } from './domain'
import type { ThemeName } from './schema'

export type YearThemeAggregate = {
  year: number
  classified: number
  total: number
  prevalence: Record<ThemeName, number>
  meanProbability: Record<ThemeName, number>
}

export type BootstrapInterval = {
  estimate: number
  lower: number
  upper: number
  iterations: number
}

/**
 * Song-level basis: a song counted once per year from each year's final weekly
 * chart, using its best rank. This is a snapshot of the year's last chart, not
 * Billboard's official year-end ranking.
 */
export function songWeighted(rows: SongAnalysis[]): YearThemeAggregate[] {
  const unique = new Map<string, SongAnalysis>()
  for (const row of rows.filter((candidate) => candidate.chartType === 'annual-snapshot')) {
    const key = `${row.year}:${row.songId}`
    const existing = unique.get(key)
    if (!existing || row.rank < existing.rank) unique.set(key, row)
  }
  return aggregate([...unique.values()])
}

/** Exposure basis: every weekly chart appearance contributes one observation. */
export function exposureWeighted(rows: SongAnalysis[]): YearThemeAggregate[] {
  return aggregate(rows.filter((row) => row.chartType === 'weekly-hot-100'))
}

/**
 * Prevalence is the share of *classified* observations carrying each label, so
 * labels need not sum to one across themes. Abstentions are counted in `total`
 * for coverage but never in the prevalence denominator.
 */
export function aggregate(rows: SongAnalysis[]): YearThemeAggregate[] {
  type Accumulator = {
    year: number
    classified: number
    total: number
    labelCounts: Record<ThemeName, number>
    probabilitySums: Record<ThemeName, number>
  }
  const totals = new Map<number, Accumulator>()
  for (const row of rows) {
    const current = totals.get(row.year) ?? {
      year: row.year,
      classified: 0,
      total: 0,
      labelCounts: zeroRecord(),
      probabilitySums: zeroRecord(),
    }
    current.total += 1
    if (row.judgmentStatus === 'classified') {
      current.classified += 1
      for (const theme of THEMES) {
        if (row[labelKey(theme)]) current.labelCounts[theme] += 1
        current.probabilitySums[theme] += row[probabilityKey(theme)]
      }
    }
    totals.set(row.year, current)
  }
  return [...totals.values()]
    .sort((left, right) => left.year - right.year)
    .map((row) => ({
      year: row.year,
      classified: row.classified,
      total: row.total,
      prevalence: divide(row.labelCounts, row.classified),
      meanProbability: divide(row.probabilitySums, row.classified),
    }))
}

/** Overall share of classified observations carrying each label. */
export function labelPrevalence(rows: SongAnalysis[]): Record<ThemeName, number> {
  const classified = rows.filter((row) => row.judgmentStatus === 'classified')
  const counts = zeroRecord()
  for (const row of classified) {
    for (const theme of THEMES) if (row[labelKey(theme)]) counts[theme] += 1
  }
  return divide(counts, classified.length)
}

function zeroRecord(): Record<ThemeName, number> {
  return Object.fromEntries(THEMES.map((theme) => [theme, 0])) as Record<ThemeName, number>
}

function divide(
  values: Record<ThemeName, number>,
  denominator: number,
): Record<ThemeName, number> {
  return Object.fromEntries(
    THEMES.map((theme) => [theme, denominator === 0 ? 0 : values[theme] / denominator]),
  ) as Record<ThemeName, number>
}

/**
 * Wilson score interval for a proportion. Used to show sampling uncertainty for
 * a prevalence estimate without pretending that model probabilities are
 * calibrated.
 */
export function wilsonInterval(
  successes: number,
  total: number,
  confidence = 0.95,
): { lower: number; upper: number } {
  if (total <= 0) return { lower: 0, upper: 1 }
  const z = confidence === 0.95 ? 1.959963984540054 : 1.959963984540054
  const p = successes / total
  const z2 = z * z
  const denominator = 1 + z2 / total
  const centre = p + z2 / (2 * total)
  const margin = z * Math.sqrt((p * (1 - p)) / total + z2 / (4 * total * total))
  return {
    lower: Math.max(0, (centre - margin) / denominator),
    upper: Math.min(1, (centre + margin) / denominator),
  }
}

/**
 * Non-parametric interval for a mean, retained for continuous scores. The seeded
 * generator keeps published reports reproducible.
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
      total += scores[Math.floor(random() * scores.length)]!
    }
    return total / scores.length
  }).sort((left, right) => left - right)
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
  if (lower === upper) return sorted[lower]!
  return sorted[lower]! + (sorted[upper]! - sorted[lower]!) * (position - lower)
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (1664525 * state + 1013904223) >>> 0
    return state / 2 ** 32
  }
}
