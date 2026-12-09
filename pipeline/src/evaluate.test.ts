// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest'
import type { SongJudgment } from './domain'
import { labelAgreement, parseLabeledSet, scoreLabels } from './evaluate'
import { judgment } from './fixtures'

const judgments = new Map<string, SongJudgment>([
  ['a', judgment({ attraction: 0.9, conflict: 0.8 })],
  ['b', judgment({ commitment: 0.9 })],
  ['c', judgment({}, { status: 'no-source' })],
])

describe('evaluation metrics', () => {
  it('computes per-label precision and recall only from judged songs', () => {
    const scores = scoreLabels(judgments, [
      { songId: 'a', themes: ['attraction', 'commitment'] },
      { songId: 'b', themes: ['commitment'] },
      { songId: 'c', themes: ['attraction'] },
    ])
    const attraction = scores.find((score) => score.theme === 'attraction')!
    const commitment = scores.find((score) => score.theme === 'commitment')!
    const breakup = scores.find((score) => score.theme === 'breakup')!

    expect(attraction).toMatchObject({ support: 1, truePositive: 1, falsePositive: 0 })
    expect(attraction.precision).toBe(1)
    expect(attraction.recall).toBe(1)
    expect(commitment).toMatchObject({ support: 2, truePositive: 1, falseNegative: 1 })
    expect(commitment.recall).toBeCloseTo(0.5)
    expect(breakup.precision).toBeNull()
  })

  it('measures label agreement as Jaccard similarity', () => {
    const left = judgment({ attraction: 0.9, conflict: 0.8 })
    expect(labelAgreement(left, left)).toBe(1)
    expect(labelAgreement(left, judgment({ attraction: 0.9 }))).toBeCloseTo(0.5)
    expect(labelAgreement(left, judgment({ commitment: 0.9 }))).toBe(0)
  })

  it('rejects a labelled set with unknown themes', () => {
    expect(() => parseLabeledSet('{"songId":"a","themes":["heartbreak"]}')).toThrow(
      'Unknown labelled theme',
    )
  })
})
