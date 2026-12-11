// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest'
import { analyzeAppearances } from './analysis'
import type { ChartAppearance } from './domain'
import { unavailableJudgment } from './domain'
import { judgment, syntheticAppearances } from './fixtures'

const appearance = (songId: string): ChartAppearance => ({
  ...syntheticAppearances[0]!,
  songId,
  title: songId === 'known' ? 'Known Song' : 'Missing Song',
  rank: songId === 'known' ? 1 : 2,
})

describe('analysis evidence join', () => {
  it('preserves missing evidence as an explicit status without dropping chart records', async () => {
    const rows = await analyzeAppearances(
      [appearance('known'), appearance('missing')],
      async (row) =>
        row.songId === 'known'
          ? judgment({ commitment: 0.9 })
          : unavailableJudgment('no-source', `missing-evidence:${row.source}`),
    )

    expect(rows).toHaveLength(2)
    expect(rows[0]?.judgmentStatus).toBe('classified')
    expect(rows[0]?.labelCommitment).toBe(true)
    expect(rows[1]?.judgmentStatus).toBe('no-source')
    expect(rows[1]?.labelCommitment).toBe(false)
    expect(rows[1]?.provenance).toBe('missing-evidence:billboard-fixture')
  })

  it('judges each song once and reuses the judgment across its appearances', async () => {
    const weekly = {
      ...appearance('repeated'),
      chartType: 'weekly-hot-100' as const,
      chartDate: '2020-01-04',
    }
    const second = { ...weekly, chartDate: '2020-01-11' }
    let calls = 0

    const rows = await analyzeAppearances([weekly, second], async () => {
      calls += 1
      return judgment({ affection: 0.8 })
    })

    expect(calls).toBe(1)
    expect(rows).toHaveLength(2)
    expect(rows.every((row) => row.labelAffection)).toBe(true)
  })
})
