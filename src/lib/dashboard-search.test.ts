// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest'
import { dashboardSearchSchema as searchSchema } from '../lib/dashboard-search'

describe('Loveless URL filters', () => {
  it('accepts supported chart and genre filters', () => {
    expect(searchSchema.parse({ chartType: 'weekly-hot-100', genre: 'Rhythm & blues' })).toEqual({
      chartType: 'weekly-hot-100',
      genre: 'Rhythm & blues',
    })
  })

  it('rejects unsupported chart types and malformed genre values', () => {
    expect(() => searchSchema.parse({ chartType: 'monthly' })).toThrow()
    expect(() => searchSchema.parse({ genre: "rock' OR 1=1 --" })).toThrow()
    expect(() => searchSchema.parse({ genre: 'x'.repeat(65) })).toThrow()
  })
})
