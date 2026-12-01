// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import type { SongRow } from '~/lib/data'
import { type ThemeKey, themeLabels } from '~/lib/data'

function dominantTheme(row: SongRow): { label: string; score: number } {
  const scores: Record<ThemeKey, number> = {
    attraction: row.themeAttraction,
    dysfunction: row.themeDysfunction,
    commitment: row.themeCommitment,
    lust: row.themeLust,
    other: row.themeOther,
  }
  const best = (Object.keys(scores) as ThemeKey[]).sort((a, b) => scores[b] - scores[a])[0]
  return { label: themeLabels[best], score: scores[best] }
}

export function SongRows({ rows }: Readonly<{ rows: SongRow[] }>) {
  const classified = rows.filter((r) => r.classificationStatus !== 'abstained')
  if (classified.length === 0) return null
  return (
    <div className="song-rows">
      {classified.slice(0, 10).map((row) => {
        const theme = dominantTheme(row)
        return (
          <div className="song-row" key={`${row.chartType}-${row.songId}-${row.chartDate}`}>
            <span className="rank">{row.year}</span>
            <span>
              <strong>{row.title}</strong>
              <small>{row.artist}</small>
            </span>
            <span className="song-theme">{theme.label}</span>
          </div>
        )
      })}
    </div>
  )
}
