// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import type { ChartAppearance } from './domain'

export type SongSample = {
  songId: string
  title: string
  artist: string
  year: number
  bestRank: number
  appearances: number
}

/**
 * Deterministic per-year sample, spread evenly across the year's songs ordered
 * by best rank. Even spacing keeps the sample from collapsing onto the top ten
 * while remaining reproducible: the same chart history always yields the same
 * songs.
 */
export function stratifiedSample(
  records: readonly ChartAppearance[],
  perYear: number,
  years?: readonly number[],
): SongSample[] {
  if (!Number.isInteger(perYear) || perYear < 1) {
    throw new Error('Sample size per year must be a positive integer')
  }
  const grouped = new Map<number, Map<string, SongSample>>()
  for (const record of records) {
    if (years && !years.includes(record.year)) continue
    const forYear = grouped.get(record.year) ?? new Map<string, SongSample>()
    const existing = forYear.get(record.songId)
    if (existing) {
      existing.appearances += 1
      if (record.rank < existing.bestRank) existing.bestRank = record.rank
    } else {
      forYear.set(record.songId, {
        songId: record.songId,
        title: record.title,
        artist: record.artist,
        year: record.year,
        bestRank: record.rank,
        appearances: 1,
      })
    }
    grouped.set(record.year, forYear)
  }

  const sample: SongSample[] = []
  for (const year of [...grouped.keys()].sort((left, right) => left - right)) {
    const songs = [...grouped.get(year)!.values()].sort(
      (left, right) => left.bestRank - right.bestRank || left.songId.localeCompare(right.songId),
    )
    if (songs.length <= perYear) {
      sample.push(...songs)
      continue
    }
    for (let index = 0; index < perYear; index += 1) {
      const position = Math.floor(((index + 0.5) * songs.length) / perYear)
      sample.push(songs[Math.min(position, songs.length - 1)]!)
    }
  }
  return sample
}
