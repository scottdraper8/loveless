// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest'
import { type ChartAppearance, classifyLyrics, flattenAnalysis } from './domain'
import { exposureWeighted, songWeighted } from './statistics'

const appearance = (
  chartType: ChartAppearance['chartType'],
  chartDate: string,
): ChartAppearance => ({
  source: 'billboard-fixture',
  chartType,
  chartDate,
  year: 2020,
  rank: 1,
  weeksOnChart: 1,
  songId: 'same-song',
  title: 'Same Song',
  artist: 'An Artist',
  genre: 'pop',
})

describe('analysis aggregation', () => {
  it('counts a year-end song once even when it also has repeated weekly appearances', () => {
    const classification = classifyLyrics('I promise forever, together, always.')
    const rows = [
      flattenAnalysis(appearance('year-end-top-100', '2020-12-31'), classification),
      flattenAnalysis(appearance('weekly-hot-100', '2020-01-01'), classification),
      flattenAnalysis(appearance('weekly-hot-100', '2020-01-08'), classification),
    ]
    expect(songWeighted(rows)[0].denominator).toBe(1)
    expect(exposureWeighted(rows)[0].denominator).toBe(2)
    expect(songWeighted(rows)[0].commitment).toBeGreaterThan(0.5)
  })

  it('keeps the best-ranked duplicate year-end appearance', () => {
    const classification = classifyLyrics('I promise forever, together, always.')
    const rows = [
      flattenAnalysis({ ...appearance('year-end-top-100', '2020-12-31'), rank: 8 }, classification),
      flattenAnalysis({ ...appearance('year-end-top-100', '2020-12-31'), rank: 2 }, classification),
    ]
    expect(songWeighted(rows)[0].denominator).toBe(1)
  })

  it('excludes abstentions from theme prevalence denominators', () => {
    const classified = flattenAnalysis(
      { ...appearance('weekly-hot-100', '2020-01-01'), songId: 'classified' },
      classifyLyrics('I promise forever, together, always.'),
    )
    const abstained = flattenAnalysis(
      { ...appearance('weekly-hot-100', '2020-01-08'), songId: 'abstained' },
      classifyLyrics(''),
    )

    const result = exposureWeighted([classified, abstained])
    expect(result[0]?.denominator).toBe(1)
    expect(result[0]?.commitment).toBeGreaterThan(0.5)
    expect(result[0]?.other).toBeLessThan(0.5)
  })
})
