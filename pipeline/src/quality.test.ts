// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest'
import { assertQuality } from './quality'
import { songAnalysisSchema } from './schema'

const row = (overrides: Record<string, unknown> = {}) =>
  songAnalysisSchema.parse({
    source: 'test',
    chartType: 'year-end-top-100',
    chartDate: '2020-12-31',
    year: 2020,
    rank: 1,
    weeksOnChart: 4,
    songId: 'song-1',
    title: 'A Song',
    artist: 'An Artist',
    genre: 'pop',
    themeAttraction: 0.2,
    themeDysfunction: 0.2,
    themeCommitment: 0.4,
    themeLust: 0.1,
    themeOther: 0.1,
    confidence: 0.8,
    featureMethod: 'test',
    classificationVersion: 'test-v1',
    classificationStatus: 'baseline',
    provenance: 'test-fixture',
    ...overrides,
  })

describe('dataset quality checks', () => {
  it('reports source and classification coverage', () => {
    const report = assertQuality([row(), row({ songId: 'song-2', rank: 2 })])
    expect(report.rowCount).toBe(2)
    expect(report.sourceCounts).toEqual({ test: 2 })
    expect(report.classificationCounts.baseline).toBe(2)
    expect(report.abstainedRate).toBe(0)
  })

  it('rejects duplicate positions and chart metadata drift', () => {
    expect(() => assertQuality([row(), row()])).toThrow('Duplicate chart position')
    expect(() => assertQuality([row({ year: 2021 })])).toThrow('year does not match')
    expect(() => assertQuality([row({ rank: 101 })])).toThrow('exceeds Top 100')
  })
})
