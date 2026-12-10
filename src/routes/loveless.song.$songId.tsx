// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import {
  activeThemes,
  type JudgmentStatus,
  probabilityFor,
  type SongRow,
  themeLabels,
} from '~/lib/data'
import { getSongDataset } from '~/lib/duckdb'
import { Route as LovelessRoute } from './loveless'

export const Route = createFileRoute('/loveless/song/$songId')({
  component: SongDetail,
  head: () => ({ meta: [{ title: 'Song evidence' }] }),
})

const unjudgedReasons: Record<Exclude<JudgmentStatus, 'classified'>, string> = {
  'no-source': 'no lyric source matched this song',
  'ambiguous-match': 'the lyric match was ambiguous, so it was not judged',
  instrumental: 'the track is instrumental',
  error: 'the lyric source failed',
}

function SongDetail() {
  const dataset = LovelessRoute.useLoaderData()
  const { songId } = Route.useParams()
  const [row, setRow] = useState<SongRow | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (dataset.status !== 'published') return
    let active = true
    void (async () => {
      try {
        const db = await getSongDataset(dataset.assetPath)
        const found = await db.querySong(songId)
        if (active) {
          if (found) setRow(found)
          else setError('No record for that song is in this release.')
        }
      } catch (reason) {
        if (active) {
          setError(reason instanceof Error ? reason.message : 'The dataset could not be read.')
        }
      }
    })()
    return () => {
      active = false
    }
  }, [dataset, songId])

  if (dataset.status === 'closed') {
    return (
      <main>
        <h1>Song evidence</h1>
        <p>{dataset.message}</p>
        <p>
          <Link to="/loveless">Back to Loveless</Link>
        </p>
      </main>
    )
  }

  const themes = row ? activeThemes(row) : []

  return (
    <main>
      <h1>{row ? row.title : 'Song evidence'}</h1>
      {error && <p role="alert">{error}</p>}
      {!row && !error && <p role="status">Loading song evidence…</p>}
      {row && (
        <>
          <p>
            {row.artist} — {row.year}, chart rank {row.rank} on the{' '}
            {row.chartType === 'weekly-hot-100'
              ? `weekly chart of ${row.chartDate}`
              : `${row.year} final weekly chart`}
            .
          </p>
          <h2>Judgment</h2>
          <p>
            {row.judgmentStatus === 'classified'
              ? 'Judged'
              : `Not judged — ${unjudgedReasons[row.judgmentStatus]}.`}
          </p>
          {row.judgmentStatus === 'classified' && (
            <table>
              <caption>Themes and the model's per-question probability</caption>
              <thead>
                <tr>
                  <th scope="col">Theme</th>
                  <th scope="col">Label</th>
                  <th scope="col">Model probability</th>
                </tr>
              </thead>
              <tbody>
                {themes.map((theme) => (
                  <tr key={theme}>
                    <th scope="row">{themeLabels[theme]}</th>
                    <td>Yes</td>
                    <td>{probabilityFor(row, theme).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <h2>Provenance</h2>
          <ul>
            <li>Evidence source: {row.evidenceSource}</li>
            <li>Match quality: {row.matchQuality}</li>
            <li>Rubric: {row.rubricVersion}</li>
            <li>Model: {row.judgmentModel}</li>
            <li>Weakest positive probability: {row.weakestProbability.toFixed(2)}</li>
            <li>Provenance: {row.provenance}</li>
          </ul>
          <p>
            The probability is the model's own per-question estimate. It is not a calibrated
            probability that the song carries the theme. Lyric text is never published.
          </p>
        </>
      )}
      <p>
        <Link to="/loveless">Back to Loveless</Link>
      </p>
    </main>
  )
}
