// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest'
import { aggregateRows, type SongRow } from './data'

const row = (year: number, chartType: SongRow['chartType'], attraction: number): SongRow => ({
  songId: `${year}-${chartType}`,
  title: 'Fixture song',
  artist: 'Fixture artist',
  genre: 'pop',
  year,
  chartType,
  chartDate: `${year}-12-31`,
  rank: 1,
  weeksOnChart: 1,
  themeAttraction: attraction,
  themeDysfunction: 0,
  themeCommitment: 1 - attraction,
  themeLust: 0,
  themeOther: 0,
  confidence: 0.8,
  classificationVersion: 'test',
  classificationStatus: 'baseline',
  featureMethod: 'test',
  provenance: 'test',
})

describe('client-side data transforms', () => {
  it('aggregates theme scores and preserves the observation denominator', () => {
    const result = aggregateRows([
      row(2020, 'year-end-top-100', 0.25),
      row(2020, 'year-end-top-100', 0.75),
    ])
    expect(result).toHaveLength(1)
    expect(result[0].denominator).toBe(2)
    expect(result[0].attraction).toBeCloseTo(0.5)
    expect(result[0].commitment).toBeCloseTo(0.5)
  })
})
