// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import {
  type ChartAppearance,
  flattenAnalysis,
  type SongAnalysis,
  type SongJudgment,
} from './domain'

/**
 * A judgment resolves one song. Classification is per song, not per chart
 * appearance, so repeated appearances of the same song reuse one judgment.
 */
export type SongJudge = (appearance: ChartAppearance) => Promise<SongJudgment>

/**
 * Joins chart appearances to song judgments without dropping songs whose
 * evidence is unavailable. Missing evidence becomes an explicit judgment status,
 * so downstream coverage stays inspectable.
 */
export async function analyzeAppearances(
  appearances: readonly ChartAppearance[],
  judge: SongJudge,
): Promise<SongAnalysis[]> {
  const judgments = new Map<string, SongJudgment>()
  const rows: SongAnalysis[] = []
  for (const appearance of appearances) {
    let judgment = judgments.get(appearance.songId)
    if (!judgment) {
      judgment = await judge(appearance)
      judgments.set(appearance.songId, judgment)
    }
    rows.push(flattenAnalysis(appearance, judgment))
  }
  return rows
}
