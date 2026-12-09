// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest'
import { flattenAnalysis, unavailableJudgment } from './domain'
import { judgment, syntheticAppearances } from './fixtures'
import { exposureWeighted, labelPrevalence, songWeighted, wilsonInterval } from './statistics'

const annual = syntheticAppearances.filter((row) => row.chartType === 'annual-snapshot')
const weekly = syntheticAppearances.filter((row) => row.chartType === 'weekly-hot-100')

describe('multi-label aggregation', () => {
  it('computes independent prevalence over classified observations', () => {
    const rows = [
      flattenAnalysis(annual[0]!, judgment({ attraction: 0.9, conflict: 0.7 })),
      flattenAnalysis(annual[1]!, judgment({ commitment: 0.8 })),
    ]

    const [year] = songWeighted(rows).filter((aggregate) => aggregate.year === 2018)
    expect(year?.classified).toBe(2)
    expect(year?.total).toBe(2)
    expect(year?.prevalence.attraction).toBeCloseTo(0.5)
    expect(year?.prevalence.conflict).toBeCloseTo(0.5)
    expect(year?.prevalence.commitment).toBeCloseTo(0.5)
    expect(year?.prevalence.bereavement).toBe(0)
    expect(year?.meanProbability.attraction).toBeCloseTo(0.45)
  })

  it('counts a song once per year but every weekly appearance for exposure', () => {
    const repeated = weekly[0]!
    const rows = [
      flattenAnalysis(annual[3]!, judgment({ desire: 0.9 })),
      flattenAnalysis(repeated, judgment({ desire: 0.9 })),
      flattenAnalysis({ ...repeated, chartDate: '2019-04-13' }, judgment({ desire: 0.9 })),
    ]

    const annual2019 = songWeighted(rows).find((aggregate) => aggregate.year === 2019)
    const weekly2019 = exposureWeighted(rows).find((aggregate) => aggregate.year === 2019)
    expect(annual2019?.total).toBe(1)
    expect(weekly2019?.total).toBe(2)
  })

  it('keeps abstentions in coverage but out of the prevalence denominator', () => {
    const rows = [
      flattenAnalysis(weekly[0]!, judgment({ affection: 0.9 })),
      flattenAnalysis(weekly[1]!, unavailableJudgment('instrumental', 'test:instrumental')),
    ]

    const [year] = exposureWeighted(rows)
    expect(year?.total).toBe(2)
    expect(year?.classified).toBe(1)
    expect(year?.prevalence.affection).toBe(1)
    expect(labelPrevalence(rows).affection).toBe(1)
  })

  it('reports a Wilson interval that narrows with the sample', () => {
    const small = wilsonInterval(5, 10)
    const large = wilsonInterval(500, 1000)
    expect(small.lower).toBeGreaterThan(0)
    expect(small.upper).toBeLessThan(1)
    expect(large.upper - large.lower).toBeLessThan(small.upper - small.lower)
  })
})
