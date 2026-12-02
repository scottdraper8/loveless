// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { access, copyFile, mkdir, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { DuckDBInstance } from '@duckdb/node-api'
import { analyzeAppearances } from './analysis'
import {
  assertNoReleaseArtifactsWithoutManifest,
  manifestFilePath,
  publishDataset,
  readManifest,
  readSummary,
  verifyManifestFiles,
} from './publish'
import { assertQuality } from './quality'
import { assertSourceRights } from './rights'
import { CommunityJsonSource } from './sources'

async function ingestCommunity(): Promise<void> {
  await assertSourceRights(
    ['billboard-community'],
    ['acquire', 'transform', 'analyze', 'public-distribution'],
  )
  const maxAgeValue = process.env.BILLBOARD_SOURCE_MAX_AGE_DAYS
  const source = new CommunityJsonSource({
    baseUrl: process.env.BILLBOARD_SOURCE_BASE_URL,
    maxAgeDays: maxAgeValue === undefined ? undefined : Number(maxAgeValue),
  })
  const throughDate =
    process.env.BILLBOARD_INGEST_THROUGH_DATE ?? new Date().toISOString().slice(0, 10)
  console.log(`Fetching community chart history through ${throughDate}…`)
  const snapshot = await source.fetchHistory(throughDate)
  const rows = await analyzeAppearances(snapshot.records, async () => null)
  assertQuality(rows)
  const manifest = await publishDataset(rows, {
    sourceMetadata: snapshot.responses,
    limitations: [
      `Community chart history through ${throughDate}; ${snapshot.excludedFutureDateCount} future-dated source charts excluded.`,
      `${snapshot.incompleteChartDates.length} historical charts contain 99 records and are published without synthetic padding: ${snapshot.incompleteChartDates.join(', ')}.`,
      'Genre metadata is currently unavailable from the chart source and is recorded as unknown.',
      'No authorized song-analysis evidence is connected; chart appearances are explicit abstentions and excluded from theme prevalence denominators.',
    ],
  })
  console.log(
    `Published ${rows.length} abstained rows from ${snapshot.selectedChartCount} weekly charts as ${manifest.datasetVersion}`,
  )
}

async function ensureLocal(): Promise<void> {
  try {
    const manifest = await readManifest()
    const parquet = manifestFilePath(manifest, 'song_analysis.parquet')
    await Promise.all([
      access(parquet),
      assertSourceRights(manifest.sources, [
        'acquire',
        'transform',
        'analyze',
        'public-distribution',
      ]),
    ])
    console.log(`Using authorized local dataset at ${parquet}`)
  } catch {
    console.log(
      'No authorized analytical dataset is available; the application will show the rights-closed state.',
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
      'No authorized release is available; no local release artifacts exist. Rights-closed validation passed without building a dataset.',
    )
    return
  }
  await assertSourceRights(manifest.sources, [
    'acquire',
    'transform',
    'analyze',
    'public-distribution',
  ])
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
        themes: ['attraction', 'dysfunction', 'commitment', 'lust', 'other'],
        output:
          'No default synthetic dataset is emitted; public releases require documented rights.',
      },
      null,
      2,
    ),
  )
}

async function sourceDryRun(): Promise<void> {
  await assertSourceRights(['billboard-community'], ['acquire'])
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
if (command === 'ingest-community') await ingestCommunity()
else if (command === 'ensure-local') await ensureLocal()
else if (command === 'validate') await validate()
else if (command === 'inspect') await inspect()
else if (command === 'source-dry-run') await sourceDryRun()
else if (command === 'prepare-local-assets') await prepareLocalAssets()
else if (command === 'prepare-worker-assets') await prepareWorkerAssets()
else throw new Error(`Unknown command: ${command ?? '<missing>'}`)
