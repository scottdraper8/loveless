// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { createHash } from 'node:crypto'
import { type ChartAppearance, parseChartAppearance } from './domain'
import type { RawChartRecordInput } from './schema'

export type RawChartRecord = RawChartRecordInput

export function normalizeRecord(raw: RawChartRecord): ChartAppearance {
  return parseChartAppearance({
    ...raw,
    title: normalizeDisplayText(raw.title),
    artist: normalizeDisplayText(raw.artist),
    genre: normalizeDisplayText(raw.genre ?? 'unknown'),
    weeksOnChart: raw.weeksOnChart ?? 0,
    songId: canonicalSongId(raw.title, raw.artist),
  })
}

export function canonicalSongId(title: string, artist: string): string {
  const identity = `${normalizeIdentityText(title)}::${normalizeIdentityText(artist)}`
  return createHash('sha256').update(identity).digest('hex').slice(0, 16)
}

export function deduplicateAppearances(records: readonly ChartAppearance[]): ChartAppearance[] {
  const unique = new Map<string, ChartAppearance>()
  for (const record of records) {
    const key = `${record.source}:${record.chartType}:${record.chartDate}:${record.rank}`
    const existing = unique.get(key)
    if (existing && existing.songId !== record.songId) {
      throw new Error(`Conflicting songs for chart position ${key}`)
    }
    unique.set(key, record)
  }
  return [...unique.values()].sort(
    (left, right) => left.chartDate.localeCompare(right.chartDate) || left.rank - right.rank,
  )
}

function normalizeDisplayText(value: string): string {
  return value.normalize('NFKC').replace(/\s+/g, ' ').trim()
}

export function normalizeIdentityText(value: string): string {
  return normalizeDisplayText(value)
    .toLocaleLowerCase('en-US')
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}
