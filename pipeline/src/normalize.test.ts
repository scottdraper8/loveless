// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest'
import { canonicalSongId, deduplicateAppearances, normalizeRecord } from './normalize'

const raw = (overrides: Partial<Parameters<typeof normalizeRecord>[0]> = {}) => ({
  source: 'billboard-fixture',
  chartType: 'weekly-hot-100' as const,
  chartDate: '2020-01-04',
  year: 2020,
  rank: 1,
  title: '  First  Light  ',
  artist: 'The Paper Satellites',
  genre: 'indie  pop',
  ...overrides,
})

describe('source normalization', () => {
  it('normalizes display fields and creates a stable canonical identity', () => {
    const first = normalizeRecord(raw())
    const second = normalizeRecord(raw({ title: 'First Light', artist: 'THE PAPER SATELLITES' }))
    expect(first.title).toBe('First Light')
    expect(first.genre).toBe('indie pop')
    expect(first.songId).toBe(second.songId)
    expect(first.songId).toBe(canonicalSongId('First Light', 'The Paper Satellites'))
  })

  it('deduplicates repeated chart positions without changing chronology', () => {
    const first = normalizeRecord(raw({ chartDate: '2020-01-11', rank: 2 }))
    const duplicate = normalizeRecord(raw({ chartDate: '2020-01-04', rank: 1 }))
    expect(deduplicateAppearances([first, duplicate, duplicate])).toEqual([duplicate, first])
  })

  it('rejects conflicting records for the same chart position', () => {
    const first = normalizeRecord(raw())
    const conflict = normalizeRecord(raw({ title: 'Different Song' }))
    expect(() => deduplicateAppearances([first, conflict])).toThrow('Conflicting songs')
  })
})
