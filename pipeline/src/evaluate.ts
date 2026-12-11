// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { type SongJudgment, THEMES } from './domain'
import type { ThemeName } from './schema'

export type LabeledSong = { songId: string; themes: string[] }

export type LabelScore = {
  theme: ThemeName
  support: number
  truePositive: number
  falsePositive: number
  falseNegative: number
  precision: number | null
  recall: number | null
}

/**
 * Per-label precision and recall against a labelled set. Precision is null when
 * the classifier made no positive prediction for the label, which is different
 * from being wrong, so it is reported as null rather than zero.
 */
export function scoreLabels(
  judgments: ReadonlyMap<string, SongJudgment>,
  labeled: readonly LabeledSong[],
): LabelScore[] {
  return THEMES.map((theme) => {
    let support = 0
    let truePositive = 0
    let falsePositive = 0
    let falseNegative = 0
    for (const entry of labeled) {
      const judgment = judgments.get(entry.songId)
      if (!judgment || judgment.status !== 'classified') continue
      const expected = entry.themes.includes(theme)
      const predicted = judgment.labels[theme]
      if (expected) support += 1
      if (expected && predicted) truePositive += 1
      else if (!expected && predicted) falsePositive += 1
      else if (expected && !predicted) falseNegative += 1
    }
    const predictedPositive = truePositive + falsePositive
    return {
      theme,
      support,
      truePositive,
      falsePositive,
      falseNegative,
      precision: predictedPositive === 0 ? null : truePositive / predictedPositive,
      recall: support === 0 ? null : truePositive / support,
    }
  })
}

/** Jaccard similarity of two judgment label sets; 1 means identical. */
export function labelAgreement(left: SongJudgment, right: SongJudgment): number {
  const union = new Set<string>()
  let shared = 0
  for (const theme of THEMES) {
    if (left.labels[theme] || right.labels[theme]) union.add(theme)
    if (left.labels[theme] && right.labels[theme]) shared += 1
  }
  return union.size === 0 ? 1 : shared / union.size
}

export function parseLabeledSet(text: string): LabeledSong[] {
  return text
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => {
      const parsed = JSON.parse(line) as LabeledSong
      if (!parsed.songId || !Array.isArray(parsed.themes)) {
        throw new Error('Each labelled line needs songId and themes')
      }
      for (const theme of parsed.themes) {
        if (!THEMES.includes(theme as ThemeName)) {
          throw new Error(`Unknown labelled theme: ${theme}`)
        }
      }
      return parsed
    })
}
