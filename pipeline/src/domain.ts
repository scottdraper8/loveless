// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { type ChartAppearanceInput, chartAppearanceSchema } from './schema'

export const THEMES = ['attraction', 'dysfunction', 'commitment', 'lust', 'other'] as const

export type Theme = (typeof THEMES)[number]

export type ChartAppearance = ChartAppearanceInput

export type SongAnalysis = {
  source: string
  chartDate: string
  songId: string
  title: string
  artist: string
  genre: string
  year: number
  chartType: ChartAppearance['chartType']
  rank: number
  weeksOnChart: number
  themeAttraction: number
  themeDysfunction: number
  themeCommitment: number
  themeLust: number
  themeOther: number
  confidence: number
  featureMethod: string
  classificationVersion: string
  classificationStatus: 'baseline' | 'semantic-review' | 'abstained'
  provenance: string
}

export type ThemeScores = Record<Theme, number>

export type ThemeClassification = {
  scores: ThemeScores
  confidence: number
  status: 'baseline' | 'semantic-review' | 'abstained'
  version: string
}

export function parseChartAppearance(input: unknown): ChartAppearance {
  return chartAppearanceSchema.parse(input)
}

export function normalizeScores(scores: Partial<ThemeScores>): ThemeScores {
  const values = Object.fromEntries(
    THEMES.map((theme) => [theme, Math.max(0, scores[theme] ?? 0)]),
  ) as ThemeScores
  const total = Object.values(values).reduce((sum, value) => sum + value, 0)
  if (total === 0) return { attraction: 0, dysfunction: 0, commitment: 0, lust: 0, other: 1 }
  return Object.fromEntries(THEMES.map((theme) => [theme, values[theme] / total])) as ThemeScores
}

const rules: Record<Exclude<Theme, 'other'>, Array<{ pattern: RegExp; weight: number }>> = {
  attraction: [
    { pattern: /\bmeet\b/gi, weight: 1 },
    { pattern: /spark|crush|near me|first sight|drawn|butterfl|begin/gi, weight: 1.2 },
  ],
  dysfunction: [
    { pattern: /goodbye|leave|broken|hurt|lie|alone|regret|fight|gone|cry/gi, weight: 1 },
    { pattern: /never again|not enough|without you/gi, weight: 1.4 },
  ],
  commitment: [
    { pattern: /always|forever|home|together|promise|stay|faithful|years|through/gi, weight: 1 },
    { pattern: /until the end|for life|count on me/gi, weight: 1.4 },
  ],
  lust: [
    { pattern: /body|touch|fire|night|desire|heat|skin|want you|move/gi, weight: 1 },
    { pattern: /come closer|take it off|all night/gi, weight: 1.4 },
  ],
}

export function classifyLyrics(text: string): ThemeClassification {
  const scores: Partial<ThemeScores> = {}
  for (const theme of ['attraction', 'dysfunction', 'commitment', 'lust'] as const) {
    scores[theme] = rules[theme].reduce(
      (score, rule) => score + (text.match(rule.pattern)?.length ?? 0) * rule.weight,
      0,
    )
  }
  const totalSignal = Object.values(scores).reduce((sum, value) => sum + (value ?? 0), 0)
  scores.other = totalSignal === 0 ? 1 : 0.15
  const normalized = normalizeScores(scores)
  const ranked = Object.values(normalized).sort((a, b) => b - a)
  const margin = ranked[0] - (ranked[1] ?? 0)
  const confidence = totalSignal === 0 ? 0.25 : Math.min(0.95, 0.45 + margin * 0.7)
  return {
    scores: normalized,
    confidence,
    status: confidence < 0.52 ? 'abstained' : 'baseline',
    version: 'deterministic-lexical-v2',
  }
}

export function flattenAnalysis(
  appearance: ChartAppearance,
  classification: ReturnType<typeof classifyLyrics>,
  provenance = 'synthetic-test-input',
): SongAnalysis {
  return {
    ...appearance,
    themeAttraction: classification.scores.attraction,
    themeDysfunction: classification.scores.dysfunction,
    themeCommitment: classification.scores.commitment,
    themeLust: classification.scores.lust,
    themeOther: classification.scores.other,
    confidence: classification.confidence,
    featureMethod: 'deterministic-lexical',
    classificationVersion: classification.version,
    classificationStatus: classification.status,
    provenance,
  }
}
