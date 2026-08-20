import { describe, expect, it } from 'vitest'
import { analyzeAppearances } from './analysis'
import { fixtureSongs } from './fixtures'
import { buildSummaryAsset } from './publish'

describe('published summary asset', () => {
  it('preserves the annual song and weekly exposure estimands', async () => {
    const rows = await analyzeAppearances(fixtureSongs, async (appearance) => ({
      text: fixtureSongs.find((fixture) => fixture.songId === appearance.songId)?.lyricText ?? '',
      provenance: 'test-fixture',
    }))
    const summary = buildSummaryAsset(rows, 'dataset-test', '2024-01-08T00:00:00.000Z')

    expect(summary.datasetVersion).toBe('dataset-test')
    expect(summary.chartTypes['year-end-top-100'].summary).toMatchObject({
      rowCount: 4,
      yearCount: 2,
    })
    expect(summary.chartTypes['year-end-top-100'].aggregates).toEqual([
      expect.objectContaining({ year: 2018, denominator: 2 }),
      expect.objectContaining({ year: 2019, denominator: 2 }),
    ])
    expect(summary.chartTypes['weekly-hot-100'].summary).toMatchObject({
      rowCount: 2,
      yearCount: 1,
    })
    expect(summary.chartTypes['weekly-hot-100'].aggregates[0]).toEqual(
      expect.objectContaining({ year: 2019, denominator: 2 }),
    )
  })
})
