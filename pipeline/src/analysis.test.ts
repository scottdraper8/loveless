import { describe, expect, it } from 'vitest'
import { analyzeAppearances } from './analysis'
import type { ChartAppearance } from './domain'

const appearance = (songId: string): ChartAppearance => ({
  source: 'test',
  chartType: 'year-end-top-100',
  chartDate: '2020-12-31',
  year: 2020,
  rank: songId === 'known' ? 1 : 2,
  weeksOnChart: 4,
  songId,
  title: songId === 'known' ? 'Known Song' : 'Missing Song',
  artist: 'Test Artist',
  genre: 'pop',
})

describe('lyric analysis pipeline', () => {
  it('joins available lyric evidence and preserves missing records as abstentions', async () => {
    const rows = await analyzeAppearances(
      [appearance('known'), appearance('missing')],
      async (row) =>
        row.songId === 'known'
          ? { text: 'I promise forever, together, always.', provenance: 'licensed:test' }
          : null,
    )

    expect(rows[0]?.classificationStatus).toBe('baseline')
    expect(rows[0]?.provenance).toBe('licensed:test')
    expect(rows[1]?.classificationStatus).toBe('abstained')
    expect(rows[1]?.confidence).toBe(0.25)
    expect(rows[1]?.provenance).toBe('missing-lyrics:test')
  })
})
