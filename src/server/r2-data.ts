// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { type DatasetManifest, manifestSchema } from '../../pipeline/src/schema'

export const activeManifestKey = 'published/manifest.json'
const publicDataPrefix = '/loveless/data/'
const allowedFiles = new Set(['song_analysis.parquet', 'summary.json'])

export interface R2ObjectMetadata {
  size: number
  httpEtag: string
  uploaded: Date
  httpMetadata?: { contentType?: string; cacheControl?: string }
}

export interface R2ObjectBody extends R2ObjectMetadata {
  body: ReadableStream<Uint8Array>
}

export interface PrivateR2Bucket {
  head(key: string): Promise<R2ObjectMetadata | null>
  get(
    key: string,
    options?: { range?: { offset: number; length: number }; onlyIf?: Headers },
  ): Promise<R2ObjectBody | null>
}

type ParsedRange = { offset: number; length: number; end: number }

export async function handleLovelessDataRequest(
  request: Request,
  bucket: PrivateR2Bucket | undefined,
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } })
  }
  if (!bucket) return unavailable('The analytical data store is not configured.')

  const pathname = new URL(request.url).pathname
  if (!pathname.startsWith(publicDataPrefix)) return notFound()
  const publicKey = pathname.slice(publicDataPrefix.length)
  // Match raw URL text against the allowlist. Encoded separators, dot segments,
  // query strings and arbitrary object keys never reach R2.
  if (publicKey !== 'manifest.json' && !isAllowedObjectKey(publicKey)) return notFound()

  const manifestObject = await bucket.get(activeManifestKey)
  if (!manifestObject) return unavailable('No analytical dataset is currently published.')
  let manifest: DatasetManifest
  let manifestBytes: Uint8Array
  try {
    manifestBytes = new Uint8Array(await new Response(manifestObject.body).arrayBuffer())
    manifest = manifestSchema.parse(JSON.parse(new TextDecoder().decode(manifestBytes)))
  } catch {
    return unavailable('The active dataset manifest is invalid.')
  }

  if (publicKey === 'manifest.json') {
    return serveObject(
      request,
      bucket,
      activeManifestKey,
      manifestObject,
      'application/json',
      manifestBytes,
    )
  }

  const file = manifest.files.find(
    (candidate) =>
      allowedFiles.has(candidate.name) &&
      candidate.path === `releases/${manifest.datasetVersion}/${candidate.name}` &&
      candidate.path === publicKey,
  )
  if (!file) return notFound()

  const metadata = await bucket.head(file.path)
  if (!metadata) return unavailable('A file listed by the active dataset manifest is missing.')
  if (metadata.size !== file.bytes) {
    return unavailable('A file listed by the active dataset manifest has an unexpected size.')
  }
  return serveObject(request, bucket, file.path, metadata, contentType(file.name))
}

function isAllowedObjectKey(key: string): boolean {
  const match =
    /^releases\/([A-Za-z0-9][A-Za-z0-9._-]{0,127})\/(song_analysis\.parquet|summary\.json)$/.exec(
      key,
    )
  return match !== null
}

async function serveObject(
  request: Request,
  bucket: PrivateR2Bucket,
  key: string,
  metadata: R2ObjectMetadata | R2ObjectBody,
  type: string,
  storedBytes?: Uint8Array,
): Promise<Response> {
  const headers = new Headers({
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, no-cache',
    'Content-Type': type,
    ETag: metadata.httpEtag,
    'Last-Modified': metadata.uploaded.toUTCString(),
  })
  const size = metadata.size
  const ifMatch = request.headers.get('If-Match')
  if (ifMatch && !etagListMatches(ifMatch, metadata.httpEtag, true)) {
    return new Response(null, { status: 412, headers })
  }
  const ifUnmodifiedSince = request.headers.get('If-Unmodified-Since')
  if (!ifMatch && ifUnmodifiedSince && isAfter(metadata.uploaded, ifUnmodifiedSince)) {
    return new Response(null, { status: 412, headers })
  }

  const ifNoneMatch = request.headers.get('If-None-Match')
  if (ifNoneMatch && etagListMatches(ifNoneMatch, metadata.httpEtag, false)) {
    return new Response(null, { status: 304, headers })
  }
  const ifModifiedSince = request.headers.get('If-Modified-Since')
  if (!ifNoneMatch && ifModifiedSince && !isAfter(metadata.uploaded, ifModifiedSince)) {
    return new Response(null, { status: 304, headers })
  }

  let parsedRange: ParsedRange | undefined
  const hasRange = request.headers.has('Range')
  const rangeHeader = request.headers.get('Range') ?? ''
  if (hasRange) {
    const candidateRange = parseSingleByteRange(rangeHeader, size)
    if (!candidateRange) {
      headers.set('Content-Range', `bytes */${size}`)
      headers.set('Content-Length', '0')
      return new Response(null, { status: 416, headers })
    }
    const ifRange = request.headers.get('If-Range')
    if (!ifRange || ifRangeMatches(ifRange, metadata)) {
      parsedRange = candidateRange
    }
  }

  const status = parsedRange ? 206 : 200
  headers.set('Content-Length', String(parsedRange?.length ?? size))
  if (parsedRange)
    headers.set('Content-Range', `bytes ${parsedRange.offset}-${parsedRange.end}/${size}`)
  if (request.method === 'HEAD') return new Response(null, { status, headers })

  if (storedBytes) {
    const bytes = parsedRange
      ? storedBytes.slice(parsedRange.offset, parsedRange.end + 1)
      : storedBytes
    return new Response(bytes.slice().buffer as ArrayBuffer, { status, headers })
  }
  let object: R2ObjectBody | null
  try {
    object = await bucket.get(
      key,
      parsedRange
        ? { range: { offset: parsedRange.offset, length: parsedRange.length } }
        : undefined,
    )
  } catch (error) {
    if (parsedRange && isR2InvalidRange(error)) {
      headers.set('Content-Range', `bytes */${size}`)
      headers.set('Content-Length', '0')
      return new Response(null, { status: 416, headers })
    }
    return unavailable('The requested analytical data file could not be read.')
  }
  if (!object) return unavailable('The requested analytical data file is missing.')
  return new Response(object.body, { status, headers })
}

function isR2InvalidRange(error: unknown): boolean {
  return error instanceof Error && /\(10039\)$/.test(error.message)
}

export function parseSingleByteRange(header: string, size: number): ParsedRange | undefined {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header)
  if (!match || (!match[1] && !match[2]) || !Number.isSafeInteger(size) || size <= 0)
    return undefined
  const startText = match[1]
  const endText = match[2]
  if (!startText) {
    const suffix = Number(endText)
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return undefined
    const length = Math.min(suffix, size)
    return { offset: size - length, length, end: size - 1 }
  }

  const offset = Number(startText)
  const requestedEnd = endText ? Number(endText) : size - 1
  if (
    !Number.isSafeInteger(offset) ||
    !Number.isSafeInteger(requestedEnd) ||
    offset < 0 ||
    requestedEnd < offset ||
    offset >= size
  ) {
    return undefined
  }
  const end = Math.min(requestedEnd, size - 1)
  return { offset, length: end - offset + 1, end }
}

function ifRangeMatches(value: string, metadata: R2ObjectMetadata): boolean {
  if (value.startsWith('W/')) return false
  if (value.startsWith('"')) return value === metadata.httpEtag
  const date = Date.parse(value)
  return (
    Number.isFinite(date) &&
    Math.floor(metadata.uploaded.getTime() / 1000) <= Math.floor(date / 1000)
  )
}

function etagListMatches(header: string, etag: string, strong: boolean): boolean {
  if (header.trim() === '*') return true
  const target = strong ? etag : stripWeak(etag)
  return header.split(',').some((item) => {
    const candidate = item.trim()
    return (
      candidate !== '*' &&
      (strong
        ? !candidate.startsWith('W/') && candidate === target
        : stripWeak(candidate) === target)
    )
  })
}

function stripWeak(etag: string): string {
  return etag.startsWith('W/') ? etag.slice(2) : etag
}

function isAfter(uploaded: Date, value: string): boolean {
  const date = Date.parse(value)
  return Number.isFinite(date) && Math.floor(uploaded.getTime() / 1000) > Math.floor(date / 1000)
}

function contentType(name: string): string {
  return name === 'summary.json' ? 'application/json' : 'application/vnd.apache.parquet'
}

function notFound(): Response {
  return new Response('Not Found', { status: 404 })
}

function unavailable(message: string): Response {
  return new Response(message, { status: 503, headers: { 'Cache-Control': 'no-store' } })
}
