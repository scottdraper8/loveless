// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest'
import { flattenAnalysis } from './domain'
import { judgment, syntheticAppearances } from './fixtures'
import { manifestSchema, songAnalysisSchema } from './schema'

const validRow = flattenAnalysis(
  syntheticAppearances[0]!,
  judgment({ attraction: 0.9, conflict: 0.6 }),
)

const validManifest = {
  schemaVersion: 2,
  status: 'published',
  datasetVersion: 'dataset-test',
  generatedAt: '2026-01-01T00:00:00.000Z',
  rowCount: 1,
  yearRange: [2020, 2020],
  sources: ['test-source'],
  rubricVersion: 'rubric-test',
  judgmentModel: 'test-model',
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
  it('accepts independent multi-label probabilities that do not sum to one', () => {
    const parsed = songAnalysisSchema.parse(validRow)
    expect(parsed.labelAttraction).toBe(true)
    expect(parsed.labelConflict).toBe(true)
    expect(parsed.probAttraction + parsed.probConflict).toBeCloseTo(1.5)
  })

  it('allows a judged song that carries no relationship theme', () => {
    const parsed = songAnalysisSchema.parse({
      ...validRow,
      labelAttraction: false,
      labelConflict: false,
    })
    expect(parsed.judgmentStatus).toBe('classified')
    expect(parsed.labelAttraction).toBe(false)
  })

  it('rejects theme labels on an unclassified row', () => {
    expect(() => songAnalysisSchema.parse({ ...validRow, judgmentStatus: 'no-source' })).toThrow(
      'must not carry theme labels',
    )
  })

  it('rejects invalid chart dates, ranks and probabilities', () => {
    expect(() => songAnalysisSchema.parse({ ...validRow, chartDate: '2020/12/31' })).toThrow()
    expect(() => songAnalysisSchema.parse({ ...validRow, rank: 0 })).toThrow()
    expect(() => songAnalysisSchema.parse({ ...validRow, probAttraction: 1.2 })).toThrow()
  })

  it('rejects manifests without sources, release files or rubric metadata', () => {
    expect(() => manifestSchema.parse({ ...validManifest, sources: [] })).toThrow()
    expect(() => manifestSchema.parse({ ...validManifest, files: [] })).toThrow()
    expect(() => manifestSchema.parse({ ...validManifest, rubricVersion: '' })).toThrow()
  })
})
