// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest'
import type { SongJudgment } from './domain'
import { judgment } from './fixtures'
import {
  buildReviewSheet,
  hasReviewedRows,
  parseReviewSheet,
  reviewHeader,
  selectReviewSongs,
} from './review'
import type { SongSample } from './sample'

const song = (songId: string, title = songId): SongSample => ({
  songId,
  title,
  artist: 'Artist',
  year: 1999,
  bestRank: 1,
  appearances: 1,
})

const judgments = new Map<string, SongJudgment>([
  ['a', judgment({ attraction: 0.9 })],
  ['b', judgment({ commitment: 0.9 })],
  ['c', judgment({}, { status: 'no-source' })],
])

describe('review sheet', () => {
  it('samples judged songs deterministically without exposing model labels', () => {
    const songs = [song('a'), song('b'), song('c'), song('d', 'Title, with "quotes"')]
    const first = buildReviewSheet({ songs, judgments, size: 2, seed: 7 })
    const second = buildReviewSheet({ songs, judgments, size: 2, seed: 7 })

    expect(first).toBe(second)
    const rows = first.trim().split('\n')
    expect(rows[0]).toBe(reviewHeader.join(','))
    expect(rows).toHaveLength(3)
    for (const row of rows.slice(1)) {
      expect(row.split(',').slice(4)).toEqual(Array.from({ length: 11 }, () => ''))
    }
  })

  it('only samples classified songs', () => {
    const sheet = buildReviewSheet({
      songs: [song('a'), song('b'), song('c')],
      judgments,
      size: 10,
    })
    expect(sheet).toContain(',a,')
    expect(sheet).toContain(',b,')
    expect(sheet).not.toContain(',c,')
  })

  it('selects the same songs for the sheet and for its lyric text', () => {
    const songs = [song('a'), song('b'), song('c')]
    const chosen = selectReviewSongs({ songs, judgments, size: 2, seed: 7 })
    const rows = buildReviewSheet({ songs, judgments, size: 2, seed: 7 })
      .trim()
      .split('\n')
      .slice(1)
      .map((row) => row.split(',')[0])

    // Copied lyric files are keyed by songId, so a mismatch would hand a
    // reviewer the text of a song that is not on the sheet.
    expect(rows).toEqual(chosen.map((entry) => entry.songId))
  })

  it('detects reviewer work without mistaking a comma in a title for an answer', () => {
    const blank = [reviewHeader.join(','), 'a,"Title, with comma",Artist,1999,,,,,,,,,,,'].join(
      '\n',
    )
    const answered = [reviewHeader.join(','), 'a,Title,Artist,1999,1,1,0,0,0,0,0,0,0,0,0'].join(
      '\n',
    )

    expect(hasReviewedRows(blank)).toBe(false)
    expect(hasReviewedRows(answered)).toBe(true)
  })

  it('round-trips reviewed answers and ignores unreviewed rows', () => {
    const sheet = [
      reviewHeader.join(','),
      'a,Title,Artist,1999,1,1,0,0,0,0,0,0,0,0,0',
      'b,Other,Artist,2000,,,,,,,,,,,',
    ].join('\n')

    expect(parseReviewSheet(sheet)).toEqual([{ songId: 'a', themes: ['attraction'] }])
  })

  it('rejects a reviewed row with an unanswered theme', () => {
    const sheet = [reviewHeader.join(','), 'a,Title,Artist,1999,1,1,0,0,0,0,0,0,0,0,'].join('\n')
    expect(() => parseReviewSheet(sheet)).toThrow('leaves other unanswered')
  })

  it('rejects an invalid theme value', () => {
    const sheet = [reviewHeader.join(','), 'a,Title,Artist,1999,1,1,0,0,0,0,0,0,0,0,maybe'].join(
      '\n',
    )
    expect(() => parseReviewSheet(sheet)).toThrow('invalid other value')
  })
})
