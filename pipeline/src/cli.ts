// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { access, copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { DuckDBInstance } from '@duckdb/node-api'
import { analyzeAppearances } from './analysis'
import { classifyEvidence } from './classifier'
import { type SongJudgment, unavailableJudgment } from './domain'
import { labelAgreement, parseLabeledSet, scoreLabels } from './evaluate'
import { listJudgedSongs, readJudgment, writeJudgment } from './judgments'
import { loadLocalEnv } from './load-env'
import { LyricLibrary } from './lyrics'
import {
  assertNoReleaseArtifactsWithoutManifest,
  manifestFilePath,
  publishDataset,
  readManifest,
  readSummary,
  verifyManifestFiles,
} from './publish'
import { assertQuality } from './quality'
import { readRepoReleaseInputs, writeRepoReleaseInputs } from './release-inputs'
import { buildReviewSheet, hasReviewedRows, parseReviewSheet, selectReviewSongs } from './review'
import { labelThreshold, rubricVersion } from './rubric'
import { type SongSample, stratifiedSample } from './sample'
import { CommunityJsonSource } from './sources'
import { decide } from './subq'

loadLocalEnv()

const dataRoot = resolve('.cache/loveless-data')
const samplePath = join(dataRoot, 'sample.json')
const labeledPath = join(dataRoot, 'labels.jsonl')
const reviewPath = join(dataRoot, 'review.csv')
const reviewLyricsPath = join(dataRoot, 'review-lyrics')
const lyricCachePath = resolve('.cache/song-analysis/lyrics')

type SampleDocument = {
  generatedAt: string
  throughDate: string
  perYear: number
  passes: number
  years: number[]
  songs: SongSample[]
}

function flag(name: string): string | undefined {
  const index = process.argv.indexOf(name)
  if (index === -1) return undefined
  const value = process.argv[index + 1]
  if (!value || value.startsWith('--')) throw new Error(`Missing value for ${name}`)
  return value
}

function numberFlag(name: string, fallback: number): number {
  const raw = flag(name)
  if (raw === undefined) return fallback
  const value = Number(raw)
  if (!Number.isFinite(value) || value < 0) throw new Error(`${name} must be a positive number`)
  return value
}

function throughDate(): string {
  const configured = process.env.BILLBOARD_INGEST_THROUGH_DATE?.trim()
  return configured || new Date().toISOString().slice(0, 10)
}

function source(): CommunityJsonSource {
  const maxAgeValue = process.env.BILLBOARD_SOURCE_MAX_AGE_DAYS?.trim()
  const baseUrl = process.env.BILLBOARD_SOURCE_BASE_URL?.trim()
  return new CommunityJsonSource({
    baseUrl: baseUrl || undefined,
    maxAgeDays: maxAgeValue ? Number(maxAgeValue) : undefined,
  })
}

async function loadSample(): Promise<SampleDocument> {
  try {
    return JSON.parse(await readFile(samplePath, 'utf8')) as SampleDocument
  } catch {
    throw new Error(`No sample at ${samplePath}; run pnpm pipeline:select-sample first`)
  }
}

async function selectSample(): Promise<void> {
  const perYear = numberFlag('--per-year', 8)
  const passes = Math.max(1, Math.floor(numberFlag('--passes', 1)))
  const cutoff = throughDate()
  const snapshot = await source().fetchHistory(cutoff)
  const bySong = new Map<string, SongSample>()
  for (let pass = 0; pass < passes; pass += 1) {
    for (const song of stratifiedSample(snapshot.records, perYear, undefined, pass)) {
      bySong.set(song.songId, song)
    }
  }
  // Later passes interleave with the first, so the sample stays evenly spread
  // and a previously judged song is never dropped by growing the sample.
  const songs = [...bySong.values()].sort(
    (left, right) =>
      left.year - right.year ||
      left.bestRank - right.bestRank ||
      left.songId.localeCompare(right.songId),
  )
  const years = [...new Set(songs.map((song) => song.year))].sort((left, right) => left - right)
  await mkdir(dataRoot, { recursive: true })
  const document: SampleDocument = {
    generatedAt: new Date().toISOString(),
    throughDate: cutoff,
    perYear,
    passes,
    years,
    songs,
  }
  await writeFile(samplePath, `${JSON.stringify(document, null, 2)}\n`, 'utf8')
  console.log(
    `Selected ${songs.length} songs across ${years.length} years (${years[0]}–${years.at(-1)}) ` +
      `from ${snapshot.selectedChartCount} weekly charts using ${passes} stratified ` +
      `pass${passes === 1 ? '' : 'es'} of up to ${perYear} songs per year.`,
  )
}

async function acquireLyrics(): Promise<void> {
  const document = await loadSample()
  const max = numberFlag('--max', document.songs.length)
  const selected = document.songs.slice(0, max)
  const concurrency = Math.max(1, Math.floor(numberFlag('--concurrency', 4)))
  const delayMs = numberFlag('--delay', 220)
  const library = await LyricLibrary.open({
    geniusToken: process.env.GENIUS_ACCESS_TOKEN,
    concurrency,
    delayMs,
    onProgress: ({ done, total, status }) => {
      if (done % 50 === 0 || done === total) console.log(`${done}/${total} ${status}`)
    },
  })
  const summary = await library.acquire(selected)
  console.log(JSON.stringify(summary, null, 2))
  if (summary.requested !== selected.length)
    throw new Error('Acquisition did not process the sample')
  console.log(
    `Lyric cache now holds ${summary.counts.found} found of ${summary.requested} requested songs.`,
  )
}

async function classifySongs(): Promise<void> {
  const apiKey = process.env.SUBQ_API_KEY
  if (!apiKey) throw new Error('SUBQ_API_KEY is not set in the environment or .env')
  const document = await loadSample()
  const max = numberFlag('--max', document.songs.length)
  const concurrency = Math.max(1, numberFlag('--concurrency', 4))
  const library = await LyricLibrary.open({ geniusToken: process.env.GENIUS_ACCESS_TOKEN })
  const judged = await listJudgedSongs()

  const counts: Record<string, number> = {}
  let done = 0
  let skipped = 0
  let next = 0
  const pending = document.songs.slice(0, max)

  const worker = async () => {
    while (next < pending.length) {
      const song = pending[next]!
      next += 1
      await judgeOne(song)
    }
  }

  const judgeOne = async (song: SongSample) => {
    const evidence = library.getEvidence(song.songId)
    if (judged.has(song.songId)) {
      skipped += 1
      return
    }
    const record = evidence
      ? { ...evidence, text: library.getText(song.songId) }
      : {
          songId: song.songId,
          status: 'not-found' as const,
          source: 'none' as const,
          matchQuality: 'none' as const,
          providerId: null,
          url: null,
          fetchedAt: new Date().toISOString(),
          text: null,
        }
    const judgment = await classifyEvidence(record, {
      apiKey,
      threshold: numberFlag('--threshold', labelThreshold),
    })
    await writeJudgment(song.songId, judgment)
    counts[judgment.status] = (counts[judgment.status] ?? 0) + 1
    done += 1
    if (done % 25 === 0) {
      console.log(`Judged ${done} songs; ${JSON.stringify(counts)}`)
    }
  }

  await Promise.all(Array.from({ length: concurrency }, worker))
  console.log(
    JSON.stringify(
      {
        sampled: pending.length,
        skippedFromCache: skipped,
        judged: done,
        counts,
      },
      null,
      2,
    ),
  )
}

async function exportJudgments(): Promise<void> {
  const document = await loadSample()
  const judgments = new Map<string, SongJudgment>()
  for (const song of document.songs) {
    const judgment = await readJudgment(song.songId)
    if (judgment) judgments.set(song.songId, judgment)
  }
  const written = await writeRepoReleaseInputs(document.songs, judgments)
  console.log(
    `Wrote ${written.judgments} judgments and ${written.songs} sample songs for committed release inputs.`,
  )
}

async function buildDataset(): Promise<void> {
  const fromRepo = process.argv.includes('--from-repo')
  const repoInputs = fromRepo ? await readRepoReleaseInputs() : null
  const localSample = repoInputs ? null : await loadSample()
  const songs: SongSample[] = repoInputs?.songs ?? localSample!.songs
  const cutoff = localSample?.throughDate ?? throughDate()
  const repoJudgments = repoInputs?.judgments ?? null
  const ids = new Set(songs.map((song) => song.songId))
  const snapshot = await source().fetchHistory(cutoff)
  const catalogSongs = new Set(snapshot.records.map((record) => record.songId)).size
  const coversCatalog = songs.length >= catalogSongs
  const records = snapshot.records.filter((record) => ids.has(record.songId))
  if (records.length === 0) throw new Error('The sample matched no chart records')

  const cache = new Map<string, SongJudgment | null>()
  const judge = async (appearance: { songId: string }) => {
    if (!cache.has(appearance.songId)) {
      cache.set(
        appearance.songId,
        repoJudgments?.get(appearance.songId) ??
          (repoJudgments ? null : await readJudgment(appearance.songId)),
      )
    }
    return (
      cache.get(appearance.songId) ??
      unavailableJudgment('no-source', `judgment:missing:${appearance.songId}`)
    )
  }
  const rows = await analyzeAppearances(records, judge)
  assertQuality(rows)

  const judged = [...cache.values()].filter((judgment): judgment is SongJudgment =>
    Boolean(judgment),
  )
  const models = [...new Set(judged.map((judgment) => judgment.model))]
  const years = [...new Set(songs.map((song) => song.year))].sort((left, right) => left - right)
  const first = years[0]
  const last = years.at(-1)
  const manifest = await publishDataset(rows, {
    rubricVersion,
    judgmentModel: models.join(', ') || 'none',
    sourceMetadata: snapshot.responses,
    limitations: [
      coversCatalog
        ? `Includes all ${catalogSongs} distinct songs in the source's Hot 100 history, covering ${years.length} years (${first}–${last}); no charting song is omitted.`
        : `Sample of ${songs.length} distinct songs, evenly spread by best chart rank within each year, covering ${years.length} years (${first}–${last}). It is not the full Hot 100 catalog.`,
      "The annual basis is each year's final weekly chart. The source publishes no official Billboard year-end chart, so this is not one.",
      `${judged.filter((judgment) => judgment.status === 'classified').length} of ${songs.length} ${coversCatalog ? 'released' : 'sampled'} songs were judged; every other ${coversCatalog ? 'released' : 'sampled'} song carries an explicit unjudged status.`,
      `Labels come from rubric ${rubricVersion} applied by ${models.join(', ') || 'no model'}; themes are independent and do not sum to one.`,
      'Model probabilities are per-question estimates, not calibrated song-level probabilities.',
      'Lyric evidence is matched by normalised title and artist. Ambiguous or missing matches are recorded as unjudged rather than guessed.',
      'No human-annotated validation of these labels has been completed; accuracy is unmeasured.',
      'Full lyrics are never published.',
    ],
  })
  console.log(
    `Published ${manifest.rowCount} rows for ${songs.length} songs as ${manifest.datasetVersion}.`,
  )
}

async function evaluate(): Promise<void> {
  const document = await loadSample()
  const judgments = new Map<string, SongJudgment>()
  const statusCounts: Record<string, number> = {}
  const sourceCounts: Record<string, number> = {}
  const matchCounts: Record<string, number> = {}
  for (const song of document.songs) {
    const judgment = await readJudgment(song.songId)
    if (!judgment) {
      statusCounts.missing = (statusCounts.missing ?? 0) + 1
      continue
    }
    judgments.set(song.songId, judgment)
    statusCounts[judgment.status] = (statusCounts[judgment.status] ?? 0) + 1
    sourceCounts[judgment.evidenceSource] = (sourceCounts[judgment.evidenceSource] ?? 0) + 1
    matchCounts[judgment.matchQuality] = (matchCounts[judgment.matchQuality] ?? 0) + 1
  }

  let scores: ReturnType<typeof scoreLabels> | null = null
  let labeledSongs: number | null = null
  try {
    const labeled = parseLabeledSet(await readFile(labeledPath, 'utf8'))
    labeledSongs = labeled.length
    scores = scoreLabels(judgments, labeled)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }

  const repeat = numberFlag('--repeat', 0)
  let agreement: { compared: number; meanJaccard: number } | null = null
  if (repeat > 0) {
    const apiKey = process.env.SUBQ_API_KEY
    if (!apiKey) throw new Error('SUBQ_API_KEY is required for a repeatability check')
    const library = await LyricLibrary.open({ geniusToken: process.env.GENIUS_ACCESS_TOKEN })
    const pool = [...judgments.entries()].filter(([, judgment]) => judgment.status === 'classified')
    const chosen = pool.slice(0, repeat)
    let total = 0
    for (const [songId, judgment] of chosen) {
      const evidence = library.getEvidence(songId)
      const text = library.getText(songId)
      if (!evidence || !text) continue
      const again = await classifyEvidence({ ...evidence, text }, { apiKey })
      total += labelAgreement(judgment, again)
    }
    agreement = {
      compared: chosen.length,
      meanJaccard: chosen.length === 0 ? 0 : total / chosen.length,
    }
  }

  console.log(
    JSON.stringify(
      {
        sampleSongs: document.songs.length,
        storedJudgments: judgments.size,
        statusCounts,
        sourceCounts,
        matchCounts,
        labeledSongs,
        scores,
        repeatability: agreement,
      },
      null,
      2,
    ),
  )
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

/**
 * Copies review lyric text beside the sheet, acquiring any song the local cache
 * no longer holds. Reviewers get the evidence with the sheet even on a fresh
 * clone whose cache was cleared.
 */
async function copyReviewLyrics(songs: readonly SongSample[]): Promise<number> {
  await mkdir(reviewLyricsPath, { recursive: true })
  let copied = 0
  const missing: SongSample[] = []
  for (const song of songs) {
    if (await exists(join(reviewLyricsPath, `${song.songId}.txt`))) {
      copied += 1
      continue
    }
    try {
      await copyFile(
        join(lyricCachePath, `${song.songId}.txt`),
        join(reviewLyricsPath, `${song.songId}.txt`),
      )
      copied += 1
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      missing.push(song)
    }
  }
  if (missing.length > 0) {
    console.log(`Acquiring lyric text for ${missing.length} review songs...`)
    const library = await LyricLibrary.open()
    const summary = await library.acquire(missing)
    console.log(JSON.stringify({ acquired: summary.counts, errors: summary.errors.slice(0, 5) }))
    for (const song of missing) {
      try {
        await copyFile(
          join(lyricCachePath, `${song.songId}.txt`),
          join(reviewLyricsPath, `${song.songId}.txt`),
        )
        copied += 1
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
    }
  }
  return copied
}

async function exportReview(): Promise<void> {
  const size = Math.floor(numberFlag('--size', 200))
  if (!process.argv.includes('--force')) {
    const existing = await readFile(reviewPath, 'utf8').catch(() => '')
    if (hasReviewedRows(existing)) {
      throw new Error(
        `${reviewPath} already has reviewed rows. Re-exporting would erase them; ` +
          'move the file aside or pass --force to replace it.',
      )
    }
  }
  const document = await loadSample()
  const judgments = new Map<string, SongJudgment>()
  for (const song of document.songs) {
    const judgment = await readJudgment(song.songId)
    if (judgment) judgments.set(song.songId, judgment)
  }
  const chosen = selectReviewSongs({ songs: document.songs, judgments, size })
  await writeFile(reviewPath, buildReviewSheet({ songs: document.songs, judgments, size }), 'utf8')
  const withText = await copyReviewLyrics(chosen)
  console.log(
    `Wrote ${chosen.length} songs to ${reviewPath} and ${withText} lyric texts to ${reviewLyricsPath}. ` +
      'For each row, read its lyric text, set reviewed to 1 and answer every theme with 1 or 0, ' +
      'then run pnpm pipeline:import-labels.',
  )
  if (withText < chosen.length) {
    console.log(
      `${chosen.length - withText} rows have no lyric text and cannot be reviewed; ` +
        'leave them blank.',
    )
  }
}

async function importLabels(): Promise<void> {
  const labeled = parseReviewSheet(await readFile(reviewPath, 'utf8'))
  await writeFile(
    labeledPath,
    `${labeled.map((entry) => JSON.stringify(entry)).join('\n')}\n`,
    'utf8',
  )
  console.log(
    `Imported ${labeled.length} labelled songs into ${labeledPath}. Run pnpm pipeline:evaluate.`,
  )
}

async function subqProbe(): Promise<void> {
  const apiKey = process.env.SUBQ_API_KEY
  if (!apiKey) throw new Error('SUBQ_API_KEY is not set in the environment or .env')
  const result = await decide({
    apiKey,
    state:
      'A song lyric says: we met in June, I knew from the first night, and we are still together years later.',
    questions: {
      romantic_partner: {
        type: 'noul',
        instructions: 'Does the text describe a romantic relationship?',
        criteria: {
          true: 'A romantic partner or romantic interest is described',
          false: 'No romantic relationship is described',
        },
      },
    },
  })
  console.log(
    JSON.stringify({ model: result.model, answers: result.answers, usage: result.usage }, null, 2),
  )
}

async function ensureLocal(): Promise<void> {
  try {
    const manifest = await readManifest()
    const parquet = manifestFilePath(manifest, 'song_analysis.parquet')
    await access(parquet)
    console.log(`Using local dataset at ${parquet}`)
  } catch {
    console.log(
      'No analytical dataset is available; the application will show the unpublished state.',
    )
  }
}

async function validate(): Promise<void> {
  let manifest: Awaited<ReturnType<typeof readManifest>>
  try {
    manifest = await readManifest()
  } catch (error) {
    if (!error || typeof error !== 'object' || !('code' in error) || error.code !== 'ENOENT') {
      throw error
    }
    await assertNoReleaseArtifactsWithoutManifest()
    console.log(
      'No analytical release is available; no local release artifacts exist. Validation passed without building a dataset.',
    )
    return
  }
  const summary = await readSummary()
  const parquetPath = manifestFilePath(manifest, 'song_analysis.parquet')
  const parquetFile = manifest.files.find((file) => file.name === 'song_analysis.parquet')
  if (!parquetFile || manifest.rowCount !== parquetFile.rows) {
    throw new Error('Manifest row count mismatch')
  }
  if (manifest.datasetVersion !== summary.datasetVersion) {
    throw new Error('Manifest and summary dataset version mismatch')
  }
  await verifyManifestFiles(manifest)
  const instance = await DuckDBInstance.create(':memory:')
  const connection = await instance.connect()
  try {
    const schemaResult = await connection.runAndReadAll(
      `SELECT * FROM read_parquet('${parquetPath.replaceAll("'", "''")}') LIMIT 0`,
    )
    await schemaResult.readAll()
    const requiredColumns = [
      'songId',
      'chartDate',
      'year',
      'chartType',
      'judgmentStatus',
      'labelAttraction',
      'probAttraction',
      'rubricVersion',
      'judgmentModel',
    ]
    for (const column of requiredColumns) {
      if (!schemaResult.columnNames().includes(column))
        throw new Error(`Missing Parquet column: ${column}`)
    }
    const countResult = await connection.runAndReadAll(
      `SELECT COUNT(*) AS row_count FROM read_parquet('${parquetPath.replaceAll("'", "''")}')`,
    )
    await countResult.readAll()
    const actualRowCount = Number(countResult.getRowObjectsJS()[0]?.row_count)
    if (actualRowCount !== manifest.rowCount)
      throw new Error(`Parquet row count mismatch: ${actualRowCount} != ${manifest.rowCount}`)
    const classified = await connection.runAndReadAll(
      `SELECT COUNT(*) AS judged FROM read_parquet('${parquetPath.replaceAll("'", "''")}') WHERE judgmentStatus = 'classified'`,
    )
    await classified.readAll()
    if (Number(classified.getRowObjectsJS()[0]?.judged) === 0) {
      throw new Error('Release contains no judged songs')
    }
  } finally {
    connection.closeSync()
    await instance.closeSync()
  }
  console.log(`Manifest valid: ${manifest.rowCount} rows`)
}

async function inspect(): Promise<void> {
  console.log(
    JSON.stringify(
      {
        rubricVersion,
        labelThreshold,
        output: 'No default synthetic dataset is emitted; a release requires song-level judgment.',
      },
      null,
      2,
    ),
  )
}

async function sourceDryRun(): Promise<void> {
  const report = await source().checkHealth()
  console.log(JSON.stringify(report, null, 2))
  if (!report.ok) process.exitCode = 1
}

async function prepareDuckDbAssets(includeWasm: boolean): Promise<void> {
  const packageRoot = resolve('node_modules/@duckdb/duckdb-wasm/dist')
  const outputRoot = resolve('public/vendor/duckdb')
  await mkdir(outputRoot, { recursive: true })
  const files = ['duckdb-browser-mvp.worker.js']
  if (includeWasm) files.push('duckdb-mvp.wasm')
  for (const file of files) {
    await copyFile(join(packageRoot, file), join(outputRoot, file))
  }
}

async function prepareLocalAssets(): Promise<void> {
  await prepareDuckDbAssets(true)
}

async function prepareWorkerAssets(): Promise<void> {
  await prepareDuckDbAssets(false)
  await rm(resolve('public/vendor/duckdb/duckdb-mvp.wasm'), { force: true })
}

const command = process.argv[2]
if (command === 'select-sample') await selectSample()
else if (command === 'acquire-lyrics') await acquireLyrics()
else if (command === 'classify') await classifySongs()
else if (command === 'build-dataset') await buildDataset()
else if (command === 'export-judgments') await exportJudgments()
else if (command === 'evaluate') await evaluate()
else if (command === 'export-review') await exportReview()
else if (command === 'import-labels') await importLabels()
else if (command === 'ensure-local') await ensureLocal()
else if (command === 'validate') await validate()
else if (command === 'inspect') await inspect()
else if (command === 'source-dry-run') await sourceDryRun()
else if (command === 'subq-probe') await subqProbe()
else if (command === 'prepare-local-assets') await prepareLocalAssets()
else if (command === 'prepare-worker-assets') await prepareWorkerAssets()
else throw new Error(`Unknown command: ${command ?? '<missing>'}`)
