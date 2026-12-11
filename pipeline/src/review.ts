// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { type SongJudgment, THEMES } from './domain'
import type { SongSample } from './sample'

export type ReviewLabels = { songId: string; themes: string[] }

export const reviewHeader = ['songId', 'title', 'artist', 'year', 'reviewed', ...THEMES] as const

type ReviewInput = {
  songs: readonly SongSample[]
  judgments: ReadonlyMap<string, SongJudgment>
  size: number
  seed?: number
}

/**
 * Deterministic selection of classified songs for human review. The same songs
 * feed both the sheet and the copied lyric text, so a reviewer always has the
 * evidence for every row.
 */
export function selectReviewSongs({
  songs,
  judgments,
  size,
  seed = 20261209,
}: ReviewInput): SongSample[] {
  if (!Number.isInteger(size) || size < 1) throw new Error('Review size must be a positive integer')
  const judged = songs.filter((song) => judgments.get(song.songId)?.status === 'classified')
  const ordered = [...judged].sort((left, right) => left.songId.localeCompare(right.songId))
  const random = mulberry32(seed)
  for (let index = ordered.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1))
    const held = ordered[index]!
    ordered[index] = ordered[swap]!
    ordered[swap] = held
  }
  return ordered.slice(0, Math.min(size, ordered.length))
}

/**
 * Deterministic spreadsheet of classified songs for human review. The sheet is
 * blind: it never contains model labels or probabilities, only the song
 * identity, so reviewers cannot anchor on the classifier they are scoring.
 * Lyric text is not written here either; it is copied beside the sheet from the
 * ignored lyric cache by songId.
 */
export function buildReviewSheet(input: ReviewInput): string {
  const chosen = selectReviewSongs(input)
  const lines = [reviewHeader.map(csvCell).join(',')]
  for (const song of chosen) {
    lines.push(
      [song.songId, song.title, song.artist, String(song.year), '', ...THEMES.map(() => '')]
        .map(csvCell)
        .join(','),
    )
  }
  return `${lines.join('\n')}\n`
}

/**
 * Reads a filled review sheet into labeled songs. A row counts only when the
 * reviewer marks it reviewed and answers every theme, so a half-filled row is
 * rejected instead of silently becoming a negative label.
 */
export function parseReviewSheet(text: string): ReviewLabels[] {
  const rows = parseCsv(text)
  if (rows.length === 0) throw new Error('Review sheet is empty')
  const header = rows[0]!.map((cell) => cell.trim())
  for (const column of reviewHeader) {
    if (!header.includes(column)) throw new Error(`Review sheet is missing the ${column} column`)
  }
  const index = Object.fromEntries(header.map((name, position) => [name, position]))
  const seen = new Set<string>()
  const labeled: ReviewLabels[] = []
  for (const [line, row] of rows.entries()) {
    if (line === 0) continue
    const get = (column: string) => (row[index[column]!] ?? '').trim()
    const songId = get('songId')
    if (!songId) continue
    if (seen.has(songId)) throw new Error(`Review sheet repeats song ${songId}`)
    seen.add(songId)
    const reviewed = get('reviewed').toLowerCase()
    if (!reviewed) continue
    if (!['1', 'true', 'yes'].includes(reviewed)) {
      throw new Error(`Review row ${line + 1} has an invalid reviewed value`)
    }
    const themes: string[] = []
    for (const theme of THEMES) {
      const value = get(theme).toLowerCase()
      if (!value) throw new Error(`Review row ${line + 1} leaves ${theme} unanswered`)
      if (!['0', '1', 'true', 'false', 'yes', 'no'].includes(value)) {
        throw new Error(`Review row ${line + 1} has an invalid ${theme} value`)
      }
      if (value === '1' || value === 'true' || value === 'yes') themes.push(theme)
    }
    labeled.push({ songId, themes })
  }
  return labeled
}

/**
 * True when a sheet already holds reviewer answers. Re-exporting a filled sheet
 * would erase human work, so the export refuses unless forced. Parsing the CSV
 * properly matters here: titles routinely contain commas and quotes.
 */
export function hasReviewedRows(text: string): boolean {
  const rows = parseCsv(text)
  if (rows.length === 0) return false
  const header = rows[0]!.map((cell) => cell.trim())
  const reviewedColumn = header.indexOf('reviewed')
  if (reviewedColumn === -1) return false
  return rows.slice(1).some((row) => (row[reviewedColumn] ?? '').trim() !== '')
}

/** Minimal RFC 4180 parser: quoted cells may contain commas, quotes and newlines. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let cursor = 0; cursor < text.length; cursor += 1) {
    const character = text[cursor]!
    if (quoted) {
      if (character === '"' && text[cursor + 1] === '"') {
        cell += '"'
        cursor += 1
      } else if (character === '"') {
        quoted = false
      } else {
        cell += character
      }
      continue
    }
    if (character === '"') {
      quoted = true
    } else if (character === ',') {
      row.push(cell)
      cell = ''
    } else if (character === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else if (character !== '\r') {
      cell += character
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((entry) => entry.some((value) => value.trim() !== ''))
}

function csvCell(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}
