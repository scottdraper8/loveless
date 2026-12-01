// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest'
import { bootstrapInterval } from './statistics'

describe('bootstrap intervals', () => {
  it('is reproducible with a seed and contains the sample estimate', () => {
    const scores = [0.1, 0.2, 0.7, 0.8, 0.9]
    const first = bootstrapInterval(scores, { seed: 42, iterations: 500 })
    const second = bootstrapInterval(scores, { seed: 42, iterations: 500 })
    expect(first).toEqual(second)
    expect(first.lower).toBeLessThanOrEqual(first.estimate)
    expect(first.upper).toBeGreaterThanOrEqual(first.estimate)
  })

  it('handles an empty slice without inventing evidence', () => {
    expect(bootstrapInterval([])).toEqual({ estimate: 0, lower: 0, upper: 0, iterations: 0 })
  })
})
