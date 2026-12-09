// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import {
  type ChartAppearance,
  emptyLabels,
  emptyProbabilities,
  type SongJudgment,
} from './domain'
import type { ThemeName } from './schema'

/** Fictional chart-shaped inputs used by tests only; never emitted as analytical data. */
export const syntheticAppearances: ChartAppearance[] = [
  {
    source: 'billboard-fixture',
    chartType: 'annual-snapshot',
    chartDate: '2018-12-29',
    year: 2018,
    rank: 1,
    weeksOnChart: 40,
    songId: 'fixture-first-light',
    title: 'First Light',
    artist: 'The Paper Satellites',
    genre: 'indie pop',
  },
  {
    source: 'billboard-fixture',
    chartType: 'annual-snapshot',
    chartDate: '2018-12-29',
    year: 2018,
    rank: 2,
    weeksOnChart: 35,
    songId: 'fixture-stay-home',
    title: 'Stay Home',
    artist: 'Mara North',
    genre: 'adult contemporary',
  },
  {
    source: 'billboard-fixture',
    chartType: 'annual-snapshot',
    chartDate: '2019-12-28',
    year: 2019,
    rank: 1,
    weeksOnChart: 42,
    songId: 'fixture-last-word',
    title: 'The Last Word',
    artist: 'Glass Avenue',
    genre: 'alternative',
  },
  {
    source: 'billboard-fixture',
    chartType: 'annual-snapshot',
    chartDate: '2019-12-28',
    year: 2019,
    rank: 2,
    weeksOnChart: 30,
    songId: 'fixture-neon-skin',
    title: 'Neon Skin',
    artist: 'Velvet Radio',
    genre: 'dance pop',
  },
  {
    source: 'billboard-fixture',
    chartType: 'weekly-hot-100',
    chartDate: '2019-03-02',
    year: 2019,
    rank: 1,
    weeksOnChart: 1,
    songId: 'fixture-neon-skin',
    title: 'Neon Skin',
    artist: 'Velvet Radio',
    genre: 'dance pop',
  },
  {
    source: 'billboard-fixture',
    chartType: 'weekly-hot-100',
    chartDate: '2019-04-06',
    year: 2019,
    rank: 3,
    weeksOnChart: 1,
    songId: 'fixture-neon-skin',
    title: 'Neon Skin',
    artist: 'Velvet Radio',
    genre: 'dance pop',
  },
]

const defaultProbabilities = emptyProbabilities()

export function judgment(
  labels: Partial<Record<ThemeName, number>> = {},
  overrides: Partial<SongJudgment> = {},
): SongJudgment {
  const labelled = emptyLabels()
  const probabilities = { ...defaultProbabilities }
  for (const [theme, probability] of Object.entries(labels) as Array<[ThemeName, number]>) {
    labelled[theme] = true
    probabilities[theme] = probability
  }
  return {
    labels: labelled,
    probabilities,
    scope: 'romantic',
    tone: 'mixed',
    status: 'classified',
    matchQuality: 'exact',
    evidenceSource: 'lrclib',
    model: 'test-model',
    rubricVersion: 'rubric-test',
    weakestProbability: Math.min(...(Object.values(labels) as number[]), 1),
    provenance: 'test-fixture',
    ...overrides,
  }
}

/** One representative judgment per synthetic song. */
export const syntheticJudgments: Record<string, SongJudgment> = {
  'fixture-first-light': judgment({ attraction: 0.9, affection: 0.7 }),
  'fixture-stay-home': judgment({ commitment: 0.8 }),
  'fixture-last-word': judgment({ conflict: 0.8, breakup: 0.6 }),
  'fixture-neon-skin': judgment({ desire: 0.9, 'sexual-content': 0.8 }),
}
