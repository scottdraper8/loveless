// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest'
import { flattenAnalysis } from './domain'
import { judgment, syntheticAppearances } from './fixtures'
import { assertQuality } from './quality'

const base = syntheticAppearances[0]!
const row = (overrides: Record<string, unknown> = {}) =>
  ({ ...flattenAnalysis(base, judgment({ attraction: 0.9 })), ...overrides }) as ReturnType<
    typeof flattenAnalysis
  >

describe('dataset quality checks', () => {
  it('reports sources, judgment status and label prevalence', () => {
    const report = assertQuality([
      row(),
      row({ songId: 'song-2', rank: 2, labelConflict: true }),
    ])
    expect(report.rowCount).toBe(2)
    expect(report.sourceCounts).toEqual({ 'billboard-fixture': 2 })
    expect(report.statusCounts.classified).toBe(2)
    expect(report.classifiedRate).toBe(1)
    expect(report.labelPrevalence.attraction).toBe(1)
    expect(report.labelPrevalence.conflict).toBe(0.5)
  })

  it('rejects duplicate positions, chart drift and a classified row without evidence', () => {
    expect(() => assertQuality([row(), row()])).toThrow('Duplicate chart position')
    expect(() => assertQuality([row({ year: 2021 })])).toThrow('year does not match')
    expect(() => assertQuality([row({ rank: 101 })])).toThrow('exceeds Top 100')
    expect(() => assertQuality([row({ matchQuality: 'none' })])).toThrow(
      'Classified row without matched evidence',
    )
  })
})
