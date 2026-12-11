// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import type { ThemeName } from './schema'
import type { DecisionQuestion } from './subq'

/**
 * A fixed, versioned rubric. Bump the version whenever any question wording,
 * criteria or the label threshold changes, because published judgments record
 * which rubric produced them.
 */
export const rubricVersion = 'rubric-2026-12-09.1'

/** A label is applied when its question's probability reaches this value. */
export const labelThreshold = 0.6

const preamble =
  'Judge only what the lyric text itself says. Ignore the song title, artist, genre and any outside knowledge. ' +
  'Negation counts: "I do not love you" is not affection. Repetition does not make a theme stronger. ' +
  'Family and friendship relationships are not romantic. Metaphor alone is not sexual content.'

export const scopeQuestion: DecisionQuestion = {
  type: 'choice',
  instructions: `${preamble} Who is the relationship at the centre of this lyric mainly with?`,
  criteria: {
    romantic: 'A romantic partner or romantic interest',
    sexual: 'A sexual relationship without romance',
    family: 'A parent, child, sibling or other family member',
    friendship: 'A friend, not a romantic partner',
    other: 'Some other person or no specific person',
    uncertain: 'The text does not make this clear',
  },
}

export const toneQuestion: DecisionQuestion = {
  type: 'choice',
  instructions: `${preamble} What is the overall emotional tone toward that relationship?`,
  criteria: {
    positive: 'Warm, happy, grateful or hopeful',
    negative: 'Bitter, angry, hurt or grieving',
    mixed: 'Both positive and negative feelings are clearly present',
    neutral: 'Matter-of-fact, with no clear feeling',
    unknown: 'The text gives no usable signal',
  },
}

type ThemeQuestion = { key: string; theme: ThemeName; question: DecisionQuestion }

function noul(theme: ThemeName, key: string, yes: string, no: string): ThemeQuestion {
  return {
    key,
    theme,
    question: {
      type: 'noul',
      instructions: `${preamble} ${yes.split('|')[0]}`,
      criteria: { true: yes.split('|')[1], false: no },
    },
  }
}

/**
 * Theme questions are independent. Each answers a different question about the
 * same text, so several can be true at once and none of them forces another.
 */
export const themeQuestions: readonly ThemeQuestion[] = [
  noul(
    'attraction',
    'attraction',
    'Does the lyric describe the beginning of romantic interest — meeting someone, a first spark, or falling for someone?|The text expresses initial romantic interest or attraction',
    'No beginning of romantic interest is expressed',
  ),
  noul(
    'affection',
    'affection',
    'Does the lyric express warmth, tenderness, care or love toward a partner?|The text expresses affection or love',
    'No affection or love is expressed',
  ),
  noul(
    'commitment',
    'commitment',
    'Does the lyric express an ongoing, lasting bond — staying together, fidelity, or a long-term partnership?|The text expresses commitment or a lasting bond',
    'No commitment or lasting bond is expressed',
  ),
  noul(
    'longing',
    'longing',
    'Does the lyric express missing someone, waiting for them, or wanting someone who is absent or out of reach?|The text expresses longing for an absent person',
    'No longing for an absent person is expressed',
  ),
  noul(
    'conflict',
    'conflict',
    'Does the lyric describe tension with a partner — arguing, distrust, betrayal, jealousy, or being hurt by them?|The text describes conflict with a partner',
    'No conflict with a partner is described',
  ),
  noul(
    'breakup',
    'breakup',
    'Does the lyric describe the end of a romantic relationship — separation, being left, or divorce?|The text describes the end of a romantic relationship',
    'No end of a romantic relationship is described',
  ),
  noul(
    'bereavement',
    'bereavement',
    'Does the lyric describe grief over someone who has died? A death of a partner, family member or friend counts; a breakup or separation does not.|The text describes grief over someone who died',
    'No grief over a death is described',
  ),
  noul(
    'desire',
    'desire',
    'Does the lyric express wanting someone romantically in the present, including wanting their company or touch?|The text expresses present romantic wanting',
    'No present romantic wanting is expressed',
  ),
  noul(
    'sexual-content',
    'sexual-content',
    'Does the lyric describe sexual activity or explicit sexual desire? Suggestive imagery alone does not count.|The text explicitly describes sexual activity or desire',
    'No explicit sexual activity or desire is described',
  ),
  noul(
    'other',
    'other',
    'Does the lyric address a relationship that fits none of the specific themes above, such as friendship or family, or relationship content that is present but does not fit them?|Relationship content is present but fits no specific theme',
    'No other relationship content is present',
  ),
]

export const rubricQuestions: Record<string, DecisionQuestion> = {
  scope: scopeQuestion,
  tone: toneQuestion,
  ...Object.fromEntries(themeQuestions.map((entry) => [entry.key, entry.question])),
}
