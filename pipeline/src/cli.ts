import { access, copyFile, mkdir, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { DuckDBInstance } from '@duckdb/node-api'
import { analyzeAppearances } from './analysis'
import { fixtureSongs } from './fixtures'
import { fetchLyrics, loadLyricCache } from './lyrics'
import {
  parquetPath,
  readManifest,
  readSummary,
  verifyManifestFiles,
  writeManifest,
  writeParquet,
} from './publish'
import { assertQuality } from './quality'
import { CommunityJsonSource } from './sources'

async function buildFixture(): Promise<void> {
  const lyricTextBySong = new Map(
    fixtureSongs.map((fixture) => [fixture.songId, fixture.lyricText]),
  )
  const rows = await analyzeAppearances(fixtureSongs, async (appearance) => ({
    text: lyricTextBySong.get(appearance.songId) ?? '',
    provenance: 'pipeline/fixtures/songs.json',
  }))
  assertQuality(rows)
  await writeParquet(rows)
  await writeManifest(rows)
  console.log(`Published ${rows.length} fixture rows to ${parquetPath}`)
}

async function ingestCommunity(): Promise<void> {
  const maxAgeValue = process.env.BILLBOARD_SOURCE_MAX_AGE_DAYS
  const source = new CommunityJsonSource({
    baseUrl: process.env.BILLBOARD_SOURCE_BASE_URL,
    maxAgeDays: maxAgeValue === undefined ? undefined : Number(maxAgeValue),
  })
  const throughDate =
    process.env.BILLBOARD_INGEST_THROUGH_DATE ?? new Date().toISOString().slice(0, 10)
  console.log(`Fetching community chart history through ${throughDate}…`)
  const snapshot = await source.fetchHistory(throughDate)

  const cache = await loadLyricCache()
  const cacheStats = cache.stats()
  const uniqueSongs = new Set(snapshot.records.map((r) => r.songId))
  const cachedCount = [...uniqueSongs].filter((id) => cache.getLyrics(id) !== null).length
  console.log(
    `Lyric cache: ${cacheStats.found} songs cached, ${cachedCount}/${uniqueSongs.size} unique chart songs covered`,
  )

  const rows = await analyzeAppearances(snapshot.records, async (appearance) => {
    const lyrics = cache.getLyrics(appearance.songId)
    if (lyrics === null) return null
    return {
      text: lyrics,
      provenance: `lyrics:${cache.getEntry(appearance.songId)?.source ?? 'cache'}`,
    }
  })
  assertQuality(rows)
  await writeParquet(rows)

  const classifiedCount = rows.filter((r) => r.classificationStatus !== 'abstained').length
  const coveragePct =
    uniqueSongs.size > 0 ? ((cachedCount / uniqueSongs.size) * 100).toFixed(1) : '0'

  await writeManifest(rows, {
    status: 'published',
    sourceMetadata: snapshot.responses,
    limitations: [
      `Community chart history through ${throughDate}; ${snapshot.excludedFutureDateCount} future-dated source charts excluded.`,
      `${snapshot.incompleteChartDates.length} historical charts contain 99 records and are published without synthetic padding: ${snapshot.incompleteChartDates.join(', ')}.`,
      'Genre metadata is currently unavailable from the chart source and is recorded as unknown.',
      cachedCount === 0
        ? 'No lyric evidence source is connected; classifications are explicit abstentions until an authorized lyric or analysis provider is configured.'
        : `Lyric coverage: ${coveragePct}% of unique songs (${cachedCount}/${uniqueSongs.size}). Songs without lyrics are explicit abstentions excluded from theme prevalence denominators.`,
    ],
  })
  console.log(
    `Published ${rows.length} rows (${classifiedCount} classified, ${rows.length - classifiedCount} abstained) ` +
      `from ${snapshot.selectedChartCount} weekly charts to ${parquetPath}`,
  )
}

async function fetchLyricsCommand(): Promise<void> {
  const geniusToken = process.env.GENIUS_ACCESS_TOKEN
  if (!geniusToken) {
    console.error(
      'GENIUS_ACCESS_TOKEN is not set. Get a free token at https://genius.com/api-clients',
    )
    process.exitCode = 1
    return
  }

  const maxAgeValue = process.env.BILLBOARD_SOURCE_MAX_AGE_DAYS
  const source = new CommunityJsonSource({
    baseUrl: process.env.BILLBOARD_SOURCE_BASE_URL,
    maxAgeDays: maxAgeValue === undefined ? undefined : Number(maxAgeValue),
  })
  const throughDate =
    process.env.BILLBOARD_INGEST_THROUGH_DATE ?? new Date().toISOString().slice(0, 10)
  console.log(`Loading chart history through ${throughDate} to identify unique songs…`)
  const snapshot = await source.fetchHistory(throughDate)

  const songs = extractUniqueSongs(snapshot.records)
  console.log(`Found ${songs.length} unique songs across ${snapshot.selectedChartCount} charts`)

  const retryOnly = process.argv.includes('--retry-only')
  let lastProgressLog = 0

  const report = await fetchLyrics(songs, {
    geniusToken,
    retryErrors: retryOnly || process.argv.includes('--retry-errors'),
    onProgress(done, total, songId) {
      const now = Date.now()
      if (now - lastProgressLog > 5000 || done === total) {
        const pct = ((done / total) * 100).toFixed(1)
        console.log(`  [${pct}%] ${done}/${total} — ${songId}`)
        lastProgressLog = now
      }
    },
  })

  console.log('\n── Fetch Report ──')
  console.log(`  Songs total:     ${report.songsTotal}`)
  console.log(`  Already cached:  ${report.alreadyCached}`)
  console.log(`  Fetched new:     ${report.fetchedNew}`)
  console.log(`  Found:           ${report.found}`)
  console.log(`  Not found:       ${report.notFound}`)
  console.log(`  Errors:          ${report.errors}`)
  console.log(`  Coverage:        ${report.coveragePercent}%`)
  if (report.stoppedEarly) {
    console.log(`  ⚠ Stopped early: ${report.stopReason}`)
  }
  if (report.circuitBreakerTrips > 0) {
    console.log(`  Circuit breaker trips: ${report.circuitBreakerTrips}`)
  }
}

function extractUniqueSongs(
  records: readonly { songId: string; title: string; artist: string }[],
): Array<{ songId: string; title: string; artist: string }> {
  const seen = new Map<string, { songId: string; title: string; artist: string }>()
  for (const record of records) {
    if (!seen.has(record.songId)) {
      seen.set(record.songId, {
        songId: record.songId,
        title: record.title,
        artist: record.artist,
      })
    }
  }
  return [...seen.values()]
}

async function ensureLocal(): Promise<void> {
  try {
    await Promise.all([access(parquetPath), readManifest()])
    console.log(`Using existing local dataset at ${parquetPath}`)
  } catch {
    await buildFixture()
  }
}

async function validate(): Promise<void> {
  const manifest = await readManifest()
  const summary = await readSummary()
  if (manifest.rowCount !== manifest.files[0]?.rows) throw new Error('Manifest row count mismatch')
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
      'themeAttraction',
      'themeDysfunction',
      'confidence',
      'classificationStatus',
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
        fixtureRows: fixtureSongs.length,
        themes: ['attraction', 'dysfunction', 'commitment', 'lust', 'other'],
        output: parquetPath,
      },
      null,
      2,
    ),
  )
}

async function sourceDryRun(): Promise<void> {
  const maxAgeValue = process.env.BILLBOARD_SOURCE_MAX_AGE_DAYS
  const source = new CommunityJsonSource({
    baseUrl: process.env.BILLBOARD_SOURCE_BASE_URL,
    maxAgeDays: maxAgeValue === undefined ? undefined : Number(maxAgeValue),
  })
  const report = await source.checkHealth()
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
  console.log(`Prepared local DuckDB-WASM assets in ${outputRoot}`)
}

async function prepareLocalAssets(): Promise<void> {
  await prepareDuckDbAssets(true)
}

async function prepareWorkerAssets(): Promise<void> {
  await prepareDuckDbAssets(false)
  await rm(resolve('public/vendor/duckdb/duckdb-mvp.wasm'), { force: true })
}

const command = process.argv[2]
if (command === 'build-fixture') await buildFixture()
else if (command === 'ingest-community') await ingestCommunity()
else if (command === 'fetch-lyrics') await fetchLyricsCommand()
else if (command === 'ensure-local') await ensureLocal()
else if (command === 'validate') await validate()
else if (command === 'inspect') await inspect()
else if (command === 'source-dry-run') await sourceDryRun()
else if (command === 'prepare-local-assets') await prepareLocalAssets()
else if (command === 'prepare-worker-assets') await prepareWorkerAssets()
else throw new Error(`Unknown command: ${command ?? '<missing>'}`)
