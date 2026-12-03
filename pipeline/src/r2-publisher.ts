// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { DuckDBInstance } from '@duckdb/node-api'
import { manifestFilePath, releaseRoot, verifyManifestFiles } from './publish'
import { assertPublicationRights } from './rights'
import { type DatasetManifest, datasetSummarySchema, manifestSchema } from './schema'

export const activeManifestKey = 'published/manifest.json'
export const requiredReleaseFiles = ['song_analysis.parquet', 'summary.json'] as const

export interface StoredObject {
  body: Uint8Array
  etag: string
}

export interface PublishObjectOptions {
  contentType: string
  sha256: string
  ifNoneMatch?: '*'
  ifMatch?: string
}

/** Narrow network boundary; tests use a deterministic in-memory adapter. */
export interface R2PublishAdapter {
  get(key: string): Promise<StoredObject | null>
  put(key: string, body: Uint8Array, options: PublishObjectOptions): Promise<string | null>
}

export interface PublishOptions {
  adapter: R2PublishAdapter
  dataDirectory?: string
  rightsRecordPath?: string
}

/** Validates the entire local candidate before making the first adapter call. */
export async function publishLocalCandidate(options: PublishOptions): Promise<DatasetManifest> {
  const dataDirectory = options.dataDirectory ?? releaseRoot
  const manifest = manifestSchema.parse(
    JSON.parse(await readFile(join(dataDirectory, 'manifest.json'), 'utf8')),
  )
  if (
    manifest.files.length !== requiredReleaseFiles.length ||
    !requiredReleaseFiles.every((name) => manifest.files.some((file) => file.name === name))
  ) {
    throw new Error('Candidate must contain exactly song_analysis.parquet and summary.json')
  }
  const parquetRecord = manifest.files.find((file) => file.name === 'song_analysis.parquet')
  if (!parquetRecord || parquetRecord.rows !== manifest.rowCount) {
    throw new Error('Candidate manifest Parquet row count does not match its dataset row count')
  }

  await assertPublicationRights(manifest.sources, options.rightsRecordPath)
  await verifyManifestFiles(manifest, dataDirectory)

  let parquetPath = ''
  const files = await Promise.all(
    requiredReleaseFiles.map(async (name) => {
      const record = manifest.files.find((candidate) => candidate.name === name)
      if (!record) throw new Error(`Candidate manifest does not include ${name}`)
      const bytes = await readFile(manifestFilePath(manifest, name, dataDirectory))
      const sha256 = hash(bytes)
      if (bytes.byteLength !== record.bytes || sha256 !== record.sha256) {
        throw new Error(`Candidate checksum mismatch: ${record.path}`)
      }
      if (name === 'summary.json') {
        const summary = datasetSummarySchema.parse(JSON.parse(bytes.toString('utf8')))
        if (summary.datasetVersion !== manifest.datasetVersion) {
          throw new Error('Candidate summary version does not match its manifest')
        }
        const summarizedRows = Object.values(summary.chartTypes).reduce(
          (total, slice) => total + slice.summary.rowCount,
          0,
        )
        if (summarizedRows !== manifest.rowCount) {
          throw new Error('Candidate summary row count does not match its manifest')
        }
      } else {
        parquetPath = manifestFilePath(manifest, name, dataDirectory)
      }
      return {
        key: record.path,
        bytes,
        sha256,
        contentType:
          name === 'summary.json' ? 'application/json' : 'application/vnd.apache.parquet',
      }
    }),
  )
  await assertParquetArtifact(parquetPath, manifest.rowCount)

  const manifestBytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`)
  const versionedManifestKey = `releases/${manifest.datasetVersion}/manifest.json`
  // Capture the active version before uploads begin. If another publisher
  // promotes while this release is being written, the final CAS uses this
  // older ETag and must fail instead of replacing that newer pointer.
  const current = await options.adapter.get(activeManifestKey)
  const pointerCondition = current ? { ifMatch: current.etag } : { ifNoneMatch: '*' as const }
  // Every release key is immutable. A failed upload can leave an unreachable
  // orphan, but the active pointer stays unchanged until all writes verify.
  for (const file of [
    ...files,
    {
      key: versionedManifestKey,
      bytes: manifestBytes,
      sha256: hash(manifestBytes),
      contentType: 'application/json',
    },
  ]) {
    await options.adapter.put(file.key, file.bytes, {
      contentType: file.contentType,
      sha256: file.sha256,
      ifNoneMatch: '*',
    })
    const uploaded = await options.adapter.get(file.key)
    if (
      !uploaded ||
      uploaded.body.byteLength !== file.bytes.byteLength ||
      hash(uploaded.body) !== file.sha256
    ) {
      throw new Error(`Uploaded object verification failed: ${file.key}`)
    }
  }

  const result = await options.adapter.put(activeManifestKey, manifestBytes, {
    contentType: 'application/json',
    sha256: hash(manifestBytes),
    ...pointerCondition,
  })
  if (!result)
    throw new Error(
      'Active manifest compare-and-swap failed; another publisher changed the pointer',
    )

  return manifest
}

/** Restores a retained release through the same private, conditional pointer. */
export async function rollbackPublishedRelease(
  options: PublishOptions & { datasetVersion: string },
): Promise<DatasetManifest> {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(options.datasetVersion)) {
    throw new Error('Dataset version must be a safe single path segment')
  }
  const versionedManifestKey = `releases/${options.datasetVersion}/manifest.json`
  const storedManifest = await options.adapter.get(versionedManifestKey)
  if (!storedManifest)
    throw new Error(`Retained release manifest not found: ${options.datasetVersion}`)
  const manifest = manifestSchema.parse(
    JSON.parse(Buffer.from(storedManifest.body).toString('utf8')),
  )
  if (manifest.datasetVersion !== options.datasetVersion) {
    throw new Error('Retained manifest version does not match the requested rollback version')
  }
  if (
    manifest.files.length !== requiredReleaseFiles.length ||
    !requiredReleaseFiles.every((name) => manifest.files.some((file) => file.name === name))
  ) {
    throw new Error('Retained release must contain exactly song_analysis.parquet and summary.json')
  }
  await assertPublicationRights(manifest.sources, options.rightsRecordPath)

  const current = await options.adapter.get(activeManifestKey)
  if (current) {
    const active = manifestSchema.parse(JSON.parse(Buffer.from(current.body).toString('utf8')))
    if (active.datasetVersion === manifest.datasetVersion) return manifest
  }

  for (const name of requiredReleaseFiles) {
    const record = manifest.files.find((file) => file.name === name)
    if (!record) throw new Error(`Retained manifest does not include ${name}`)
    const object = await options.adapter.get(record.path)
    if (!object) throw new Error(`Retained release object is missing: ${record.path}`)
    const digest = hash(object.body)
    if (object.body.byteLength !== record.bytes || digest !== record.sha256) {
      throw new Error(`Retained release checksum mismatch: ${record.path}`)
    }
    if (name === 'summary.json') {
      const summary = datasetSummarySchema.parse(
        JSON.parse(Buffer.from(object.body).toString('utf8')),
      )
      if (summary.datasetVersion !== manifest.datasetVersion) {
        throw new Error('Retained summary version does not match its manifest')
      }
      const summarizedRows = Object.values(summary.chartTypes).reduce(
        (total, slice) => total + slice.summary.rowCount,
        0,
      )
      if (summarizedRows !== manifest.rowCount) {
        throw new Error('Retained summary row count does not match its manifest')
      }
    }
  }

  const pointerCondition = current ? { ifMatch: current.etag } : { ifNoneMatch: '*' as const }
  const result = await options.adapter.put(activeManifestKey, storedManifest.body, {
    contentType: 'application/json',
    sha256: hash(storedManifest.body),
    ...pointerCondition,
  })
  if (!result)
    throw new Error(
      'Active manifest compare-and-swap failed; another publisher changed the pointer',
    )
  return manifest
}

async function assertParquetArtifact(path: string, expectedRows: number): Promise<void> {
  const instance = await DuckDBInstance.create(':memory:')
  const connection = await instance.connect()
  try {
    const escapedPath = path.replaceAll("'", "''")
    const schema = await connection.runAndReadAll(
      `SELECT * FROM read_parquet('${escapedPath}') LIMIT 0`,
    )
    await schema.readAll()
    for (const column of [
      'songId',
      'chartDate',
      'year',
      'chartType',
      'themeAttraction',
      'themeDysfunction',
      'confidence',
      'classificationStatus',
    ]) {
      if (!schema.columnNames().includes(column))
        throw new Error(`Missing Parquet column: ${column}`)
    }
    const count = await connection.runAndReadAll(
      `SELECT COUNT(*) AS row_count FROM read_parquet('${escapedPath}')`,
    )
    await count.readAll()
    const rowCount = Number(count.getRowObjectsJS()[0]?.row_count)
    if (rowCount !== expectedRows) {
      throw new Error(`Parquet row count mismatch: ${rowCount} != ${expectedRows}`)
    }
    const classified = await connection.runAndReadAll(
      `SELECT COUNT(*) AS classified_count FROM read_parquet('${escapedPath}') WHERE classificationStatus <> 'abstained'`,
    )
    await classified.readAll()
    if (Number(classified.getRowObjectsJS()[0]?.classified_count) === 0) {
      throw new Error('Candidate has no classified songs')
    }
  } catch (error) {
    if (
      error instanceof Error &&
      /Missing Parquet column|row count mismatch|no classified songs/.test(error.message)
    )
      throw error
    throw new Error('Candidate song_analysis.parquet is not a valid Parquet artifact', {
      cause: error,
    })
  } finally {
    connection.closeSync()
    await instance.closeSync()
  }
}

function hash(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

export interface S3AdapterConfig {
  accountId: string
  bucketName: string
  accessKeyId: string
  secretAccessKey: string
}

/** R2's S3-compatible endpoint; credentials are read only by the trusted CLI. */
export function createR2S3Adapter(config: S3AdapterConfig): R2PublishAdapter {
  const client = new S3Client({
    region: 'auto',
    endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
  })
  return {
    async get(key) {
      try {
        const response = await client.send(
          new GetObjectCommand({ Bucket: config.bucketName, Key: key }),
        )
        if (!response.Body || !response.ETag) return null
        return { body: await response.Body.transformToByteArray(), etag: response.ETag }
      } catch (error) {
        if (isNotFound(error)) return null
        throw error
      }
    },
    async put(key, body, options) {
      try {
        const response = await client.send(
          new PutObjectCommand({
            Bucket: config.bucketName,
            Key: key,
            Body: body,
            ContentLength: body.byteLength,
            ContentType: options.contentType,
            Metadata: { sha256: options.sha256 },
            IfNoneMatch: options.ifNoneMatch,
            IfMatch: options.ifMatch,
          }),
        )
        return response.ETag ?? 'stored'
      } catch (error) {
        if (isPreconditionFailed(error)) return null
        throw error
      }
    },
  }
}

function isNotFound(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (('$metadata' in error &&
      typeof error.$metadata === 'object' &&
      error.$metadata !== null &&
      'httpStatusCode' in error.$metadata &&
      error.$metadata.httpStatusCode === 404) ||
      ('name' in error && (error.name === 'NotFound' || error.name === 'NoSuchKey')))
  )
}

function isPreconditionFailed(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (('$metadata' in error &&
      typeof error.$metadata === 'object' &&
      error.$metadata !== null &&
      'httpStatusCode' in error.$metadata &&
      error.$metadata.httpStatusCode === 412) ||
      ('name' in error && error.name === 'PreconditionFailed'))
  )
}

export function localCandidateRoot(): string {
  return releaseRoot
}
