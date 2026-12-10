// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest'
import type { ChartAppearance } from './domain'
import { stratifiedSample } from './sample'

const record = (year: number, songId: string, rank: number): ChartAppearance => ({
  source: 'test',
  chartType: 'weekly-hot-100',
  chartDate: `${year}-06-01`,
  year,
  rank,
  weeksOnChart: 1,
  songId,
  title: songId,
  artist: 'Artist',
  genre: 'pop',
})

describe('stratified sampling', () => {
  it('returns a deterministic, rank-spread sample per year', () => {
    const records = Array.from({ length: 100 }, (_, index) =>
      record(2020, `song-${String(index).padStart(3, '0')}`, index + 1),
    )
    const first = stratifiedSample(records, 10)
    const second = stratifiedSample([...records].reverse(), 10)

    expect(first).toHaveLength(10)
    expect(first.map((song) => song.songId)).toEqual(second.map((song) => song.songId))
    expect(first.map((song) => song.bestRank)).toEqual([6, 16, 26, 36, 46, 56, 66, 76, 86, 96])
  })

  it('tracks the best rank and appearance count per song', () => {
    const sample = stratifiedSample(
      [record(2019, 'a', 40), record(2019, 'a', 7), record(2019, 'b', 12)],
      10,
    )
    expect(sample).toEqual([
      expect.objectContaining({ songId: 'a', bestRank: 7, appearances: 2 }),
      expect.objectContaining({ songId: 'b', bestRank: 12, appearances: 1 }),
    ])
  })

  it('interleaves a later pass without dropping the earlier songs', () => {
    const records = Array.from({ length: 100 }, (_, index) =>
      record(2020, `song-${String(index).padStart(3, '0')}`, index + 1),
    )
    const first = stratifiedSample(records, 10)
    const second = stratifiedSample(records, 10, undefined, 1)
    const firstRanks = first.map((song) => song.bestRank)
    const secondRanks = second.map((song) => song.bestRank)

    expect(secondRanks).not.toEqual(firstRanks)
    expect(firstRanks.every((rank) => !secondRanks.includes(rank))).toBe(true)
    expect([...firstRanks, ...secondRanks].sort((left, right) => left - right)).toEqual([
      6, 11, 16, 21, 26, 31, 36, 41, 46, 51, 56, 61, 66, 71, 76, 81, 86, 91, 96, 100,
    ])
  })

  it('rejects a non-positive size', () => {
    expect(() => stratifiedSample([record(2020, 'a', 1)], 0)).toThrow('positive integer')
  })

  it('rejects a negative pass', () => {
    expect(() => stratifiedSample([record(2020, 'a', 1)], 1, undefined, -1)).toThrow(
      'non-negative integer',
    )
  })
})
