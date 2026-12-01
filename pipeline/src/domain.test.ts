// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest'
import { classifyLyrics, normalizeScores } from './domain'

describe('theme analysis', () => {
  it('normalizes weighted theme scores to one', () => {
    const result = normalizeScores({ attraction: 2, dysfunction: 1 })
    expect(Object.values(result).reduce((sum, value) => sum + value, 0)).toBeCloseTo(1)
    expect(result.attraction).toBeCloseTo(2 / 3)
  })

  it('identifies relationship dysfunction from lexical signals', () => {
    const result = classifyLyrics('You lied, we fight, goodbye, and now I am alone.')
    expect(result.scores.dysfunction).toBeGreaterThan(result.scores.commitment)
    expect(result.confidence).toBeGreaterThan(0.45)
  })

  it('falls back to other when no theme signal is present', () => {
    const result = classifyLyrics('A song about weather and a quiet road.')
    expect(result.scores.other).toBe(1)
  })
})
