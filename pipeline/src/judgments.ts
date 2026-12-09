// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { type SongJudgment, THEMES } from './domain'

export const judgmentsDirectory = resolve('.cache/loveless-data/judgments')

/**
 * File-per-song judgment store. It keeps long classification runs resumable:
 * a song already judged is never sent to the model twice.
 */
export async function readJudgment(
  songId: string,
  directory = judgmentsDirectory,
): Promise<SongJudgment | null> {
  try {
    const raw = JSON.parse(await readFile(join(directory, `${songId}.json`), 'utf8'))
    return parseJudgment(raw)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

export async function writeJudgment(
  songId: string,
  judgment: SongJudgment,
  directory = judgmentsDirectory,
): Promise<void> {
  await mkdir(directory, { recursive: true })
  await writeFile(
    join(directory, `${songId}.json`),
    `${JSON.stringify(judgment, null, 2)}\n`,
    'utf8',
  )
}

export async function listJudgedSongs(directory = judgmentsDirectory): Promise<Set<string>> {
  const entries = await readdir(directory).catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  })
  return new Set(
    entries.filter((entry) => entry.endsWith('.json')).map((entry) => entry.slice(0, -5)),
  )
}

function parseJudgment(raw: unknown): SongJudgment {
  if (!raw || typeof raw !== 'object') throw new Error('Invalid stored judgment')
  const value = raw as SongJudgment
  for (const theme of THEMES) {
    if (
      typeof value.labels?.[theme] !== 'boolean' ||
      typeof value.probabilities?.[theme] !== 'number'
    ) {
      throw new Error(`Stored judgment is missing theme ${theme}`)
    }
  }
  if (!value.status || !value.provenance) throw new Error('Stored judgment is incomplete')
  return value
}
