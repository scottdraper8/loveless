// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { z } from 'zod'

const decisionsEndpoint = 'https://api.subq.ai/v1/systemone'
/**
 * Pin the current model explicitly. The provider retires older snapshots and
 * routes their requests to the successor while echoing the requested name, so
 * a retired ID would silently mislabel every judgment's provenance.
 */
export const defaultDecisionModel = 'subq-snap-1.3'

export type NoulQuestion = {
  type: 'noul'
  instructions: string
  criteria?: { true?: string; false?: string }
}

export type ChoiceQuestion = {
  type: 'choice'
  instructions: string
  criteria: Record<string, string | null>
}

export type ScoreQuestion = {
  type: 'score'
  instructions: string
  criteria: string[]
}

export type DecisionQuestion = NoulQuestion | ChoiceQuestion | ScoreQuestion

const noulAnswerSchema = z.object({
  type: z.literal('noul'),
  noul: z.number().min(0).max(1),
})

const choiceAnswerSchema = z.object({
  type: z.literal('choice'),
  choice: z.string(),
  probabilities: z.record(z.string(), z.number()),
  confidence: z.number(),
})

const scoreAnswerSchema = z.object({
  type: z.literal('score'),
  score: z.number(),
  legend: z.record(z.string(), z.string()),
  probabilities: z.record(z.string(), z.number()),
  confidence: z.number(),
})

const answerSchema = z.discriminatedUnion('type', [
  noulAnswerSchema,
  choiceAnswerSchema,
  scoreAnswerSchema,
])

export const decisionResponseSchema = z.object({
  model: z.string(),
  answers: z.record(z.string(), answerSchema),
  usage: z.object({ input_tokens: z.number(), output_tokens: z.number() }).optional(),
})

export type DecisionResponse = z.infer<typeof decisionResponseSchema>

export type DecideOptions = {
  apiKey: string
  state: string
  questions: Record<string, DecisionQuestion>
  model?: string
  timeoutMs?: number
  fetcher?: typeof fetch
}

/**
 * Sends one bounded judgment request. Answers are typed per question so the
 * caller assembles labels in code rather than consuming free text.
 */
export async function decide(options: DecideOptions): Promise<DecisionResponse> {
  const apiKey = options.apiKey.trim()
  if (!apiKey) throw new Error('SUBQ_API_KEY is not set')
  if (!options.state.trim()) throw new Error('Decision state must not be empty')
  const questionCount = Object.keys(options.questions).length
  if (questionCount < 1 || questionCount > 128) {
    throw new Error(`Decisions API accepts 1-128 questions, received ${questionCount}`)
  }

  const response = await (options.fetcher ?? fetch)(decisionsEndpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: options.model ?? defaultDecisionModel,
      state: options.state,
      questions: options.questions,
    }),
    signal: AbortSignal.timeout(options.timeoutMs ?? 60_000),
  })

  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new Error(
      `SubQ decision failed with ${response.status}: ${detail.slice(0, 300) || 'no detail'}`,
    )
  }

  return decisionResponseSchema.parse(await response.json())
}
