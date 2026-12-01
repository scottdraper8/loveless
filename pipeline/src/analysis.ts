// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { type ChartAppearance, classifyLyrics, flattenAnalysis, type SongAnalysis } from './domain'

export type LyricDocument = {
  text: string
  provenance: string
}

export type LyricLookup = (appearance: ChartAppearance) => Promise<LyricDocument | null>

/**
 * Joins chart appearances to lyric evidence without dropping songs whose
 * lyrics are unavailable. Missing evidence is represented as an abstention so
 * downstream denominators and coverage remain inspectable.
 */
export async function analyzeAppearances(
  appearances: readonly ChartAppearance[],
  lookup: LyricLookup,
): Promise<SongAnalysis[]> {
  const classificationCache = new Map<
    string,
    { classification: ReturnType<typeof classifyLyrics>; provenance: string }
  >()
  const rows: SongAnalysis[] = []

  for (const appearance of appearances) {
    let cached = classificationCache.get(appearance.songId)
    if (!cached) {
      const document = await lookup(appearance)
      const classification = classifyLyrics(document?.text ?? '')
      const provenance = document?.provenance ?? `missing-lyrics:${appearance.source}`
      cached = { classification, provenance }
      classificationCache.set(appearance.songId, cached)
    }
    rows.push(flattenAnalysis(appearance, cached.classification, cached.provenance))
  }
  return rows
}
