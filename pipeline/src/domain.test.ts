// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest'
import { flattenAnalysis, THEMES, unavailableJudgment } from './domain'
import { judgment, syntheticAppearances } from './fixtures'

describe('song judgments', () => {
  it('keeps independent labels without normalising them to one', () => {
    const row = flattenAnalysis(
      syntheticAppearances[0]!,
      judgment({ attraction: 0.9, conflict: 0.8, longing: 0.4 }),
    )

    expect(row.labelAttraction).toBe(true)
    expect(row.labelConflict).toBe(true)
    expect(row.labelLonging).toBe(true)
    expect(row.labelCommitment).toBe(false)
    expect(row.probAttraction).toBeCloseTo(0.9)
    expect(row.probConflict).toBeCloseTo(0.8)
    // Independent probabilities need not sum to one; nothing is renormalised.
    const total = THEMES.reduce(
      (sum, theme) =>
        sum +
        (row[
          `prob${theme.replace(/(^|-)([a-z])/g, (_, __, letter) => letter.toUpperCase())}` as never
        ] as unknown as number),
      0,
    )
    expect(total).toBeCloseTo(2.1)
  })

  it('produces an unclassified row with no labels for missing evidence', () => {
    const row = flattenAnalysis(
      syntheticAppearances[0]!,
      unavailableJudgment('no-source', 'missing-evidence:test'),
    )

    expect(row.judgmentStatus).toBe('no-source')
    expect(row.matchQuality).toBe('none')
    expect(row.evidenceSource).toBe('none')
    expect(THEMES.some((theme) => row[`label${theme}` as never] as unknown as boolean)).toBe(false)
    expect(row.provenance).toBe('missing-evidence:test')
  })
})
