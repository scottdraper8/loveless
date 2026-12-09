// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest'
import { classifyEvidence } from './classifier'
import type { LyricRecord } from './lyrics'
import { rubricQuestions, rubricVersion, themeQuestions } from './rubric'

const evidence = (overrides: Partial<LyricRecord> = {}): LyricRecord => ({
  songId: 'song-1',
  status: 'found',
  source: 'lrclib',
  matchQuality: 'exact',
  providerId: '11',
  url: 'https://lrclib.net/api/get?id=11',
  fetchedAt: '2026-12-09T00:00:00.000Z',
  text: 'We met in June and stayed together through the years.',
  ...overrides,
})

function answers(probabilities: Record<string, number>, overrides: Record<string, unknown> = {}) {
  const base = Object.fromEntries(
    themeQuestions.map((entry) => [
      entry.key,
      { type: 'noul', noul: probabilities[entry.key] ?? 0.1 },
    ]),
  )
  return {
    model: 'subq-snap-1.2',
    answers: {
      ...base,
      scope: {
        type: 'choice',
        choice: 'romantic',
        probabilities: { romantic: 0.9 },
        confidence: 0.9,
      },
      tone: {
        type: 'choice',
        choice: 'positive',
        probabilities: { positive: 0.8 },
        confidence: 0.8,
      },
      ...overrides,
    },
    usage: { input_tokens: 100, output_tokens: 0 },
  }
}

describe('rubric classifier', () => {
  it('assembles independent labels from separate question answers', async () => {
    const judgment = await classifyEvidence(evidence(), {
      apiKey: 'test',
      decideFn: async () =>
        answers({ attraction: 0.92, affection: 0.71, commitment: 0.35 }) as never,
    })

    expect(judgment.status).toBe('classified')
    expect(judgment.labels.attraction).toBe(true)
    expect(judgment.labels.affection).toBe(true)
    expect(judgment.labels.commitment).toBe(false)
    expect(judgment.probabilities.attraction).toBeCloseTo(0.92)
    expect(judgment.weakestProbability).toBeCloseTo(0.71)
    expect(judgment.scope).toBe('romantic')
    expect(judgment.tone).toBe('positive')
    expect(judgment.rubricVersion).toBe(rubricVersion)
    expect(judgment.provenance).toContain('lrclib:11')
  })

  it('keeps a judged song with no theme above the threshold', async () => {
    const judgment = await classifyEvidence(evidence(), {
      apiKey: 'test',
      decideFn: async () => answers({}) as never,
    })

    expect(judgment.status).toBe('classified')
    expect(Object.values(judgment.labels).some(Boolean)).toBe(false)
    expect(judgment.weakestProbability).toBe(1)
  })

  it('sends only the lyric text and the deterministic rubric', async () => {
    let received: { state: string; questions: unknown } | undefined
    await classifyEvidence(evidence(), {
      apiKey: 'test',
      decideFn: async (options) => {
        received = { state: options.state, questions: options.questions }
        return answers({ attraction: 0.9 }) as never
      },
    })

    expect(received?.state).toContain('We met in June')
    expect(received?.state).not.toContain('First Light')
    expect(received?.questions).toEqual(rubricQuestions)
  })

  it('maps missing, ambiguous and instrumental evidence to explicit statuses', async () => {
    const decideFn = (async () => {
      throw new Error('should not be called')
    }) as never

    await expect(
      classifyEvidence(evidence({ status: 'not-found', source: 'none', matchQuality: 'none' }), {
        apiKey: 'test',
        decideFn,
      }),
    ).resolves.toMatchObject({ status: 'no-source', evidenceSource: 'none' })
    await expect(
      classifyEvidence(evidence({ status: 'ambiguous', matchQuality: 'ambiguous' }), {
        apiKey: 'test',
        decideFn,
      }),
    ).resolves.toMatchObject({ status: 'ambiguous-match', matchQuality: 'ambiguous' })
    await expect(
      classifyEvidence(evidence({ status: 'instrumental' }), { apiKey: 'test', decideFn }),
    ).resolves.toMatchObject({ status: 'instrumental' })
  })

  it('records a failed model request without inventing a label', async () => {
    const judgment = await classifyEvidence(evidence(), {
      apiKey: 'test',
      decideFn: async () => {
        throw new Error('rate limited')
      },
    })

    expect(judgment.status).toBe('error')
    expect(Object.values(judgment.labels).some(Boolean)).toBe(false)
    expect(judgment.provenance).toContain('request-failed')
  })
})
