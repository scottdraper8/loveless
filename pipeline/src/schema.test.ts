// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest'
import { manifestSchema, songAnalysisSchema } from './schema'

const validRow = {
  source: 'test',
  chartType: 'year-end-top-100',
  chartDate: '2020-12-31',
  year: 2020,
  rank: 1,
  weeksOnChart: 4,
  songId: 'song-1',
  title: 'A Song',
  artist: 'An Artist',
  genre: 'pop',
  themeAttraction: 0.2,
  themeDysfunction: 0.2,
  themeCommitment: 0.4,
  themeLust: 0.1,
  themeOther: 0.1,
  confidence: 0.8,
  featureMethod: 'test',
  classificationVersion: 'test-v1',
  classificationStatus: 'baseline',
  provenance: 'test-fixture',
}

const validManifest = {
  schemaVersion: 1,
  status: 'published',
  datasetVersion: 'dataset-test',
  generatedAt: '2026-01-01T00:00:00.000Z',
  rowCount: 1,
  yearRange: [2020, 2020],
  sources: ['test-source'],
  files: [
    {
      name: 'song_analysis.parquet',
      path: 'releases/dataset-test/song_analysis.parquet',
      rows: 1,
      bytes: 1,
      sha256: '0'.repeat(64),
    },
  ],
  limitations: [],
}

describe('dataset schemas', () => {
  it('accepts a valid analysis row', () => {
    expect(songAnalysisSchema.parse(validRow)).toEqual(validRow)
  })

  it('rejects rows whose theme scores do not sum to one', () => {
    expect(() => songAnalysisSchema.parse({ ...validRow, themeOther: 0.2 })).toThrow(
      'Theme scores must sum to 1',
    )
  })

  it('rejects invalid chart dates and ranks', () => {
    expect(() => songAnalysisSchema.parse({ ...validRow, chartDate: '2020/12/31' })).toThrow()
    expect(() => songAnalysisSchema.parse({ ...validRow, rank: 0 })).toThrow()
  })

  it('rejects manifests without sources or release files', () => {
    expect(() => manifestSchema.parse({ ...validManifest, sources: [] })).toThrow()
    expect(() => manifestSchema.parse({ ...validManifest, files: [] })).toThrow()
  })
})
