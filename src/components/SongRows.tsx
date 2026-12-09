// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { activeThemes, type SongRow, themeLabels } from '~/lib/data'

const statusLabels: Record<SongRow['judgmentStatus'], string> = {
  classified: 'Judged',
  instrumental: 'Instrumental or no lyric',
  'no-source': 'No lyric source found',
  'ambiguous-match': 'Ambiguous lyric match',
  error: 'Judgment failed',
}

export function SongRows({ rows }: Readonly<{ rows: SongRow[] }>) {
  if (rows.length === 0) return null
  return (
    <table>
      <caption>Song evidence, highest-charting first</caption>
      <thead>
        <tr>
          <th scope="col">Year</th>
          <th scope="col">Song</th>
          <th scope="col">Artist</th>
          <th scope="col">Themes</th>
          <th scope="col">Evidence</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const themes = activeThemes(row)
          return (
            <tr key={`${row.chartType}-${row.songId}-${row.chartDate}`}>
              <td>{row.year}</td>
              <th scope="row">
                <a href={`/loveless/song/${row.songId}`}>{row.title}</a>
              </th>
              <td>{row.artist}</td>
              <td>
                {themes.length === 0
                  ? '—'
                  : themes.map((theme) => themeLabels[theme]).join(', ')}
              </td>
              <td>
                {statusLabels[row.judgmentStatus]}
                {row.judgmentStatus === 'classified'
                  ? ` (${row.evidenceSource}, ${row.matchQuality} match)`
                  : ''}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
