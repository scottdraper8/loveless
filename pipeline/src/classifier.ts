// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import {
  emptyLabels,
  emptyProbabilities,
  type SongJudgment,
  type ThemeLabels,
  type ThemeProbabilities,
} from './domain'
import { evidenceFingerprint, type LyricRecord } from './lyrics'
import { labelThreshold, rubricQuestions, rubricVersion, themeQuestions } from './rubric'
import type { EvidenceSource, MatchQuality, SongScope, Tone } from './schema'
import { decide, defaultDecisionModel } from './subq'

export type ClassifyOptions = {
  apiKey: string
  model?: string
  threshold?: number
  decideFn?: typeof decide
}

const maxStateCharacters = 100_000
const statePreamble =
  'Song lyric text follows. Judge only what this text says, using the questions provided.\n\n'

/**
 * Turns lyric evidence into a judgment. Missing, ambiguous, instrumental and
 * failed evidence becomes an explicit status instead of an invented label, and
 * provider errors never abort a catalog run.
 */
export async function classifyEvidence(
  evidence: LyricRecord,
  options: ClassifyOptions,
): Promise<SongJudgment> {
  const model = options.model ?? defaultDecisionModel
  const base = {
    model,
    rubricVersion,
    matchQuality: evidence.matchQuality,
    evidenceSource: evidence.source,
  }

  if (evidence.status === 'not-found') {
    return unclassified('no-source', evidence, base)
  }
  if (evidence.status === 'instrumental') {
    return unclassified('instrumental', evidence, base)
  }
  if (evidence.status === 'ambiguous') {
    return unclassified('ambiguous-match', evidence, base)
  }
  if (evidence.status !== 'found' || !evidence.text?.trim()) {
    return unclassified('error', evidence, {
      ...base,
      provenance: `${evidence.source}:${evidence.providerId ?? 'unknown'}:empty-or-missing-text`,
    })
  }

  const state = `${statePreamble}${evidence.text.slice(0, maxStateCharacters)}`
  const threshold = options.threshold ?? labelThreshold

  let response: Awaited<ReturnType<typeof decide>>
  try {
    response = await (options.decideFn ?? decide)({
      apiKey: options.apiKey,
      model,
      state,
      questions: rubricQuestions,
    })
  } catch (error) {
    return unclassified('error', evidence, {
      ...base,
      provenance: `${evidence.source}:${evidence.providerId ?? 'unknown'}:${rubricVersion}:${model}:request-failed`,
    })
  }

  const labels = emptyLabels()
  const probabilities = emptyProbabilities()
  const applied: number[] = []

  for (const entry of themeQuestions) {
    const answer = response.answers[entry.key]
    if (!answer || answer.type !== 'noul') continue
    probabilities[entry.theme] = answer.noul
    if (answer.noul >= threshold) {
      labels[entry.theme] = true
      applied.push(answer.noul)
    }
  }

  return {
    labels: labels as ThemeLabels,
    probabilities: probabilities as ThemeProbabilities,
    scope: choiceValue(
      response.answers.scope,
      ['romantic', 'sexual', 'family', 'friendship', 'other', 'uncertain'],
      'uncertain',
    ) as SongScope,
    tone: choiceValue(
      response.answers.tone,
      ['positive', 'negative', 'mixed', 'neutral', 'unknown'],
      'unknown',
    ) as Tone,
    status: 'classified',
    matchQuality: evidence.matchQuality,
    evidenceSource: evidence.source,
    model,
    rubricVersion,
    weakestProbability: applied.length === 0 ? 1 : Math.min(...applied),
    provenance: `${evidence.source}:${evidence.providerId ?? 'unknown'}:${rubricVersion}:${model}:${evidenceFingerprint(evidence.text)}`,
  }
}

function choiceValue(
  answer: { type: string; choice?: string } | undefined,
  allowed: readonly string[],
  fallback: string,
): string {
  if (answer?.type === 'choice' && answer.choice && allowed.includes(answer.choice)) {
    return answer.choice
  }
  return fallback
}

function unclassified(
  status: 'no-source' | 'instrumental' | 'ambiguous-match' | 'error',
  evidence: LyricRecord,
  meta: {
    model: string
    rubricVersion: string
    matchQuality: MatchQuality
    evidenceSource: EvidenceSource
    provenance?: string
  },
): SongJudgment {
  return {
    labels: emptyLabels(),
    probabilities: emptyProbabilities(),
    scope: 'uncertain',
    tone: 'unknown',
    status,
    matchQuality: evidence.matchQuality,
    evidenceSource: evidence.source,
    model: meta.model,
    rubricVersion: meta.rubricVersion,
    weakestProbability: 0,
    provenance:
      meta.provenance ??
      `${evidence.source}:${evidence.providerId ?? 'unknown'}:${status}:${evidence.error ?? ''}`.slice(
        0,
        200,
      ),
  }
}
