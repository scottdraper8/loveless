// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import {
  type ChartAppearanceInput,
  type ChartType,
  chartAppearanceSchema,
  type EvidenceSource,
  type JudgmentStatus,
  type MatchQuality,
  type SongAnalysisInput,
  type SongScope,
  type ThemeName,
  type Tone,
} from './schema'

export const THEMES: readonly ThemeName[] = [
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
]

/** Column suffix for each theme, so labels and probabilities stay type-safe. */
export const themeSuffix = {
  attraction: 'Attraction',
  affection: 'Affection',
  commitment: 'Commitment',
  longing: 'Longing',
  conflict: 'Conflict',
  breakup: 'Breakup',
  bereavement: 'Bereavement',
  desire: 'Desire',
  'sexual-content': 'SexualContent',
  other: 'Other',
} as const satisfies Record<ThemeName, string>

export type ThemeSuffix = (typeof themeSuffix)[ThemeName]

export function labelKey(theme: ThemeName): `label${ThemeSuffix}` {
  return `label${themeSuffix[theme]}`
}

export function probabilityKey(theme: ThemeName): `prob${ThemeSuffix}` {
  return `prob${themeSuffix[theme]}`
}

export type ChartAppearance = ChartAppearanceInput
export type SongAnalysis = SongAnalysisInput

export type ThemeLabels = Record<ThemeName, boolean>
export type ThemeProbabilities = Record<ThemeName, number>

/** A complete judgment for one song, independent of how many charts it appears on. */
export type SongJudgment = {
  labels: ThemeLabels
  probabilities: ThemeProbabilities
  scope: SongScope
  tone: Tone
  status: JudgmentStatus
  matchQuality: MatchQuality
  evidenceSource: EvidenceSource
  model: string
  rubricVersion: string
  /** Lowest probability among the labels that were set; 1 when no label is set. */
  weakestProbability: number
  provenance: string
}

export function emptyLabels(): ThemeLabels {
  return {
    attraction: false,
    affection: false,
    commitment: false,
    longing: false,
    conflict: false,
    breakup: false,
    bereavement: false,
    desire: false,
    'sexual-content': false,
    other: false,
  }
}

export function emptyProbabilities(): ThemeProbabilities {
  return {
    attraction: 0,
    affection: 0,
    commitment: 0,
    longing: 0,
    conflict: 0,
    breakup: 0,
    bereavement: 0,
    desire: 0,
    'sexual-content': 0,
    other: 0,
  }
}

export function parseChartAppearance(input: unknown): ChartAppearance {
  return chartAppearanceSchema.parse(input)
}

/**
 * Expands one song judgment across one chart appearance. Labels stay
 * independent: nothing is normalised, forced to sum to one, or reordered into a
 * single dominant theme.
 */
export function flattenAnalysis(
  appearance: ChartAppearance,
  judgment: SongJudgment,
): SongAnalysis {
  const columns: Record<string, boolean | number> = {}
  for (const theme of THEMES) {
    columns[labelKey(theme)] = judgment.labels[theme]
    columns[probabilityKey(theme)] = judgment.probabilities[theme]
  }
  return {
    ...appearance,
    songScope: judgment.scope,
    tone: judgment.tone,
    judgmentStatus: judgment.status,
    matchQuality: judgment.matchQuality,
    evidenceSource: judgment.evidenceSource,
    judgmentModel: judgment.model,
    rubricVersion: judgment.rubricVersion,
    weakestProbability: judgment.weakestProbability,
    provenance: judgment.provenance,
    ...columns,
  } as SongAnalysis
}

export function isClassified(row: Pick<SongAnalysis, 'judgmentStatus'>): boolean {
  return row.judgmentStatus === 'classified'
}

/** A judgment for a song whose evidence could not be used. */
export function unavailableJudgment(
  status: Exclude<JudgmentStatus, 'classified'>,
  provenance: string,
): SongJudgment {
  return {
    labels: emptyLabels(),
    probabilities: emptyProbabilities(),
    scope: 'uncertain',
    tone: 'unknown',
    status,
    matchQuality: status === 'ambiguous-match' ? 'ambiguous' : 'none',
    evidenceSource: 'none',
    model: 'none',
    rubricVersion: 'rubric-v1',
    weakestProbability: 0,
    provenance,
  }
}

export const chartTypeLabels: Record<ChartType, string> = {
  'weekly-hot-100': 'Weekly chart appearances',
  'annual-snapshot': "Each year's final weekly chart",
}
