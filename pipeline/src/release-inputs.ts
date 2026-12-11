// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { SongJudgment } from './domain'
import type { SongSample } from './sample'

export const repoJudgmentsPath = resolve('pipeline/judgments.jsonl')
export const repoSamplePath = resolve('pipeline/sample.json')

export type RepoReleaseInputs = {
  songs: SongSample[]
  judgments: Map<string, SongJudgment>
}

/**
 * Judgments are project-owned annotations: they contain no lyric text, only
 * labels, probabilities, statuses and a hashed provenance fingerprint. Keeping
 * them in the repository lets CI rebuild and validate a release without lyrics,
 * credentials, or hours of model calls.
 */
export async function readRepoReleaseInputs(
  samplePath = repoSamplePath,
  judgmentsPath = repoJudgmentsPath,
): Promise<RepoReleaseInputs> {
  const sample = JSON.parse(await readFile(samplePath, 'utf8')) as { songs: SongSample[] }
  if (!Array.isArray(sample.songs) || sample.songs.length === 0) {
    throw new Error('Committed sample contains no songs')
  }
  const judgments = new Map<string, SongJudgment>()
  const text = await readFile(judgmentsPath, 'utf8')
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    const entry = JSON.parse(line) as SongJudgment & { songId?: string }
    if (!entry.songId) throw new Error('Committed judgment is missing its songId')
    judgments.set(entry.songId, entry)
  }
  return { songs: sample.songs, judgments }
}

export async function writeRepoReleaseInputs(
  songs: readonly SongSample[],
  judgments: ReadonlyMap<string, SongJudgment>,
  samplePath = repoSamplePath,
  judgmentsPath = repoJudgmentsPath,
): Promise<{ songs: number; judgments: number }> {
  await mkdir(dirname(samplePath), { recursive: true })
  await writeFile(
    samplePath,
    `${JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        songCount: songs.length,
        songs,
      },
      null,
      2,
    )}\n`,
    'utf8',
  )
  const lines = [...judgments.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([songId, judgment]) => JSON.stringify({ songId, ...judgment }))
  await writeFile(judgmentsPath, `${lines.join('\n')}\n`, 'utf8')
  return { songs: songs.length, judgments: judgments.size }
}
