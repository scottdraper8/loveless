import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { JSDOM, VirtualConsole } from 'jsdom'

export type LyricCacheEntry = {
  songId: string
  title: string
  artist: string
  status: 'found' | 'not-found' | 'error'
  source: 'genius' | 'lrclib' | null
  fetchedAt: string
  error?: string
  geniusUrl?: string
}

export type FetchReport = {
  startedAt: string
  completedAt: string
  songsTotal: number
  alreadyCached: number
  fetchedNew: number
  found: number
  notFound: number
  errors: number
  circuitBreakerTrips: number
  stoppedEarly: boolean
  stopReason: string | null
  coveragePercent: number
}

export type FetchOptions = {
  geniusToken: string
  cachePath?: string
  concurrency?: number
  maxConsecutiveErrors?: number
  maxTotalErrors?: number
  notFoundTtlDays?: number
  retryErrors?: boolean
  fetcher?: typeof fetch
  onProgress?: (done: number, total: number, songId: string) => void
}

type SongInput = { songId: string; title: string; artist: string }

const DEFAULT_CACHE_DIR = resolve('.cache/song-analysis')
const NOT_FOUND_TTL_DAYS = 30

export class LyricCache {
  private entries = new Map<string, LyricCacheEntry>()
  private lyrics = new Map<string, string>()
  private readonly indexPath: string
  private readonly lyricsDir: string
  private readonly notFoundTtlMs: number

  constructor(cacheDir = DEFAULT_CACHE_DIR, notFoundTtlDays = NOT_FOUND_TTL_DAYS) {
    this.indexPath = join(cacheDir, 'lyrics-index.jsonl')
    this.lyricsDir = join(cacheDir, 'lyrics')
    this.notFoundTtlMs = notFoundTtlDays * 24 * 60 * 60 * 1000
  }

  async load(): Promise<void> {
    try {
      const content = await readFile(this.indexPath, 'utf8')
      for (const line of content.split('\n')) {
        if (!line.trim()) continue
        const entry = JSON.parse(line) as LyricCacheEntry
        this.entries.set(entry.songId, entry)
      }
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }

    for (const [songId, entry] of this.entries) {
      if (entry.status === 'found') {
        try {
          const text = await readFile(this.lyricFilePath(songId), 'utf8')
          this.lyrics.set(songId, text)
        } catch {
          this.entries.delete(songId)
        }
      }
    }
  }

  shouldFetch(songId: string, retryErrors: boolean): boolean {
    const entry = this.entries.get(songId)
    if (!entry) return true
    if (entry.status === 'found') return false
    if (entry.status === 'error') return retryErrors
    if (entry.status === 'not-found') {
      const age = Date.now() - new Date(entry.fetchedAt).getTime()
      return age > this.notFoundTtlMs
    }
    return true
  }

  getLyrics(songId: string): string | null {
    return this.lyrics.get(songId) ?? null
  }

  getEntry(songId: string): LyricCacheEntry | undefined {
    return this.entries.get(songId)
  }

  async store(entry: LyricCacheEntry, lyrics?: string): Promise<void> {
    this.entries.set(entry.songId, entry)
    await mkdir(dirname(this.indexPath), { recursive: true })
    await appendFile(this.indexPath, `${JSON.stringify(entry)}\n`, 'utf8')

    if (lyrics !== undefined && entry.status === 'found') {
      const filePath = this.lyricFilePath(entry.songId)
      await mkdir(dirname(filePath), { recursive: true })
      await writeFile(filePath, lyrics, 'utf8')
      this.lyrics.set(entry.songId, lyrics)
    }
  }

  stats(): { found: number; notFound: number; error: number; total: number } {
    let found = 0
    let notFound = 0
    let error = 0
    for (const entry of this.entries.values()) {
      if (entry.status === 'found') found++
      else if (entry.status === 'not-found') notFound++
      else error++
    }
    return { found, notFound, error, total: this.entries.size }
  }

  private lyricFilePath(songId: string): string {
    return join(this.lyricsDir, songId.slice(0, 2), `${songId}.txt`)
  }
}

class RateLimiter {
  private tail: Promise<void> = Promise.resolve()
  private delayMs: number
  private readonly baseDelayMs: number

  constructor(requestsPerSecond: number) {
    this.delayMs = 1000 / requestsPerSecond
    this.baseDelayMs = this.delayMs
  }

  acquire(): Promise<void> {
    const ticket = this.tail
    this.tail = this.tail.then(() => sleep(this.delayMs))
    return ticket
  }

  throttle(factor: number): void {
    this.delayMs = Math.min(5000, this.baseDelayMs / factor)
  }

  resetRate(): void {
    this.delayMs = this.baseDelayMs
  }
}

class CircuitBreaker {
  private consecutiveFailures = 0
  private openUntil = 0
  trips = 0

  constructor(
    private readonly threshold: number,
    private readonly resetMs: number,
  ) {}

  recordSuccess(): void {
    this.consecutiveFailures = 0
  }

  recordFailure(): void {
    this.consecutiveFailures++
    if (this.consecutiveFailures >= this.threshold) {
      this.openUntil = Date.now() + this.resetMs
      this.trips++
      this.consecutiveFailures = 0
    }
  }

  isOpen(): boolean {
    return Date.now() < this.openUntil
  }
}

const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504])
const MAX_REQUEST_RETRIES = 3

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  limiter: RateLimiter,
  fetcher: typeof fetch,
): Promise<Response> {
  let lastError: unknown
  for (let attempt = 0; attempt <= MAX_REQUEST_RETRIES; attempt++) {
    await limiter.acquire()
    let response: Response
    try {
      response = await fetcher(url, init)
    } catch (error) {
      lastError = error
      if (attempt === MAX_REQUEST_RETRIES) break
      await sleep(backoffWithJitter(attempt))
      continue
    }

    if (response.status === 429) {
      const retryAfter = retryAfterSeconds(response)
      const waitMs = retryAfter ? retryAfter * 1000 : backoffWithJitter(attempt, 2000)
      if (waitMs > 10_000) console.log(`429 rate limited — waiting ${Math.round(waitMs / 1000)}s…`)
      limiter.throttle(0.5)
      await sleep(waitMs)
      if (attempt === MAX_REQUEST_RETRIES) return response
      continue
    }

    if (RETRYABLE_STATUS.has(response.status) && attempt < MAX_REQUEST_RETRIES) {
      await sleep(backoffWithJitter(attempt))
      continue
    }

    limiter.resetRate()
    return response
  }
  throw lastError ?? new Error(`Failed after ${MAX_REQUEST_RETRIES + 1} attempts: ${url}`)
}

function backoffWithJitter(attempt: number, baseMs = 500): number {
  const exponential = baseMs * 2 ** attempt
  const jitter = Math.random() * exponential * 0.5
  return exponential + jitter
}

type GeniusSearchHit = {
  result: {
    url: string
    title: string
    primary_artist: { name: string }
  }
}

export async function searchGenius(
  title: string,
  artist: string,
  token: string,
  limiter: RateLimiter,
  fetcher: typeof fetch = globalThis.fetch,
): Promise<{ url: string; resultTitle: string; resultArtist: string } | null> {
  const query = `${title} ${artist}`
  const url = `https://api.genius.com/search?q=${encodeURIComponent(query)}`
  const response = await fetchWithRetry(
    url,
    { headers: { authorization: `Bearer ${token}` } },
    limiter,
    fetcher,
  )

  if (response.status === 401 || response.status === 403) {
    throw new GeniusAuthError(`Genius API auth failed: ${response.status}`)
  }
  if (response.status === 429) {
    throw new RateLimitError('Genius API rate limited after retries', retryAfterSeconds(response))
  }
  if (!response.ok) {
    throw new Error(`Genius API search failed: ${response.status}`)
  }

  const data = (await response.json()) as { response?: { hits?: GeniusSearchHit[] } }
  const hits = data.response?.hits
  if (!hits || hits.length === 0) return null

  const best = hits[0]!
  if (!isReasonableMatch(title, best.result.title, artist, best.result.primary_artist.name)) {
    return null
  }

  return {
    url: best.result.url,
    resultTitle: best.result.title,
    resultArtist: best.result.primary_artist.name,
  }
}

export async function scrapeGeniusLyrics(
  pageUrl: string,
  limiter: RateLimiter,
  fetcher: typeof fetch = globalThis.fetch,
): Promise<string | null> {
  const response = await fetchWithRetry(
    pageUrl,
    { headers: { accept: 'text/html' } },
    limiter,
    fetcher,
  )

  if (response.status === 429) {
    throw new RateLimitError('Genius page rate limited after retries', retryAfterSeconds(response))
  }
  if (!response.ok) return null

  const html = await response.text()
  const virtualConsole = new VirtualConsole()
  const dom = new JSDOM(html, { virtualConsole })
  const containers = dom.window.document.querySelectorAll('[data-lyrics-container="true"]')
  if (containers.length === 0) return null

  const sections: string[] = []
  for (const container of containers) {
    sections.push(extractText(container))
  }
  const lyrics = sections.join('\n').trim()
  return lyrics.length > 20 ? lyrics : null
}

function extractText(node: Node): string {
  let text = ''
  for (const child of node.childNodes) {
    if (child.nodeType === 3) {
      text += child.textContent
    } else if (child.nodeType === 1) {
      const element = child as Element
      if (element.getAttribute('data-exclude-from-selection') === 'true') continue
      if (element.tagName === 'BR') {
        text += '\n'
      } else {
        text += extractText(element)
      }
    }
  }
  return text
}

export async function fetchFromLrclib(
  title: string,
  artist: string,
  limiter: RateLimiter,
  fetcher: typeof fetch = globalThis.fetch,
): Promise<string | null> {
  const url = `https://lrclib.net/api/get?artist_name=${encodeURIComponent(artist)}&track_name=${encodeURIComponent(title)}`
  const response = await fetchWithRetry(
    url,
    { headers: { 'user-agent': 'song-analysis/0.1.0 (https://github.com)' } },
    limiter,
    fetcher,
  )

  if (response.status === 404) return null
  if (response.status === 429) {
    throw new RateLimitError('LRCLIB rate limited after retries', retryAfterSeconds(response))
  }
  if (!response.ok) {
    throw new Error(`LRCLIB request failed: ${response.status}`)
  }

  const data = (await response.json()) as { plainLyrics?: string; syncedLyrics?: string }
  const lyrics = data.plainLyrics || data.syncedLyrics
  if (!lyrics || lyrics.trim().length < 20) return null
  return lyrics.trim()
}

function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKC')
    .replace(/\(feat\.?[^)]*\)/gi, '')
    .replace(/\[feat\.?[^\]]*\]/gi, '')
    .replace(/feat\.?\s+.*/gi, '')
    .replace(/['']/g, '')
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function isReasonableMatch(
  queryTitle: string,
  resultTitle: string,
  queryArtist: string,
  resultArtist: string,
): boolean {
  const qt = normalizeForMatch(queryTitle)
  const rt = normalizeForMatch(resultTitle)
  const qa = normalizeForMatch(queryArtist)
  const ra = normalizeForMatch(resultArtist)

  const titleMatch = rt.includes(qt) || qt.includes(rt)
  if (!titleMatch) return false

  const artistWords = qa.split(' ').filter((w) => w.length > 2)
  const artistMatch = artistWords.some((word) => ra.includes(word))
  return artistMatch
}

export class GeniusAuthError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GeniusAuthError'
  }
}

export class RateLimitError extends Error {
  constructor(
    message: string,
    public readonly retryAfter: number | null,
  ) {
    super(message)
    this.name = 'RateLimitError'
  }
}

export async function fetchLyrics(songs: SongInput[], options: FetchOptions): Promise<FetchReport> {
  const startedAt = new Date().toISOString()
  const cachePath = options.cachePath ?? DEFAULT_CACHE_DIR
  const retryErrors = options.retryErrors ?? false
  const concurrency = options.concurrency ?? 5
  const maxConsecutiveErrors = options.maxConsecutiveErrors ?? 20
  const maxTotalErrors = options.maxTotalErrors ?? 100
  const fetcher = options.fetcher ?? globalThis.fetch

  const cache = new LyricCache(cachePath, options.notFoundTtlDays)
  await cache.load()

  const geniusLimiter = new RateLimiter(3)
  const lrclibLimiter = new RateLimiter(2)
  const breaker = new CircuitBreaker(maxConsecutiveErrors, 60_000)

  const uniqueSongs = deduplicateSongs(songs)
  const toFetch = uniqueSongs.filter((s) => cache.shouldFetch(s.songId, retryErrors))

  let fetchedNew = 0
  let found = 0
  let notFound = 0
  let errors = 0
  let stoppedEarly = false
  let stopReason: string | null = null

  const processOne = async (song: SongInput): Promise<void> => {
    try {
      const result = await fetchOneSong(
        song,
        options.geniusToken,
        geniusLimiter,
        lrclibLimiter,
        fetcher,
      )
      fetchedNew++

      if (result) {
        found++
        await cache.store(
          {
            songId: song.songId,
            title: song.title,
            artist: song.artist,
            status: 'found',
            source: result.source,
            fetchedAt: new Date().toISOString(),
            geniusUrl: result.geniusUrl,
          },
          result.lyrics,
        )
        breaker.recordSuccess()
      } else {
        notFound++
        await cache.store({
          songId: song.songId,
          title: song.title,
          artist: song.artist,
          status: 'not-found',
          source: null,
          fetchedAt: new Date().toISOString(),
        })
        breaker.recordSuccess()
      }
    } catch (error) {
      if (error instanceof GeniusAuthError) {
        stoppedEarly = true
        stopReason = error.message
        return
      }

      errors++
      fetchedNew++
      const errorMsg = error instanceof Error ? error.message : String(error)

      await cache.store({
        songId: song.songId,
        title: song.title,
        artist: song.artist,
        status: 'error',
        source: null,
        fetchedAt: new Date().toISOString(),
        error: errorMsg,
      })
      breaker.recordFailure()
    }

    if (options.onProgress) {
      options.onProgress(fetchedNew, toFetch.length, song.songId)
    }
  }

  let cursor = 0
  const next = (): SongInput | undefined => {
    if (stoppedEarly) return undefined
    if (errors >= maxTotalErrors) {
      stoppedEarly = true
      stopReason = `Reached ${maxTotalErrors} total errors`
      return undefined
    }
    return toFetch[cursor++]
  }

  const workers = Array.from({ length: Math.min(concurrency, toFetch.length) }, async () => {
    let song = next()
    while (song) {
      if (breaker.isOpen()) {
        console.log('Circuit breaker open — pausing 60s…')
        await sleep(60_000)
      }
      await processOne(song)
      song = next()
    }
  })
  await Promise.all(workers)

  const cacheStats = cache.stats()
  const totalUnique = uniqueSongs.length
  const coveragePercent = totalUnique === 0 ? 100 : (cacheStats.found / totalUnique) * 100

  const report: FetchReport = {
    startedAt,
    completedAt: new Date().toISOString(),
    songsTotal: totalUnique,
    alreadyCached: toFetch.length === 0 ? totalUnique : totalUnique - toFetch.length,
    fetchedNew,
    found: cacheStats.found,
    notFound: cacheStats.notFound,
    errors,
    circuitBreakerTrips: breaker.trips,
    stoppedEarly,
    stopReason,
    coveragePercent: Math.round(coveragePercent * 100) / 100,
  }

  const reportDir = join(cachePath, 'fetch-reports')
  await mkdir(reportDir, { recursive: true })
  const reportFile = join(reportDir, `${new Date().toISOString().replace(/[:.]/g, '-')}.json`)
  await writeFile(reportFile, `${JSON.stringify(report, null, 2)}\n`, 'utf8')

  return report
}

async function fetchOneSong(
  song: SongInput,
  geniusToken: string,
  geniusLimiter: RateLimiter,
  lrclibLimiter: RateLimiter,
  fetcher: typeof fetch,
): Promise<{ lyrics: string; source: 'genius' | 'lrclib'; geniusUrl?: string } | null> {
  try {
    const searchResult = await searchGenius(
      song.title,
      song.artist,
      geniusToken,
      geniusLimiter,
      fetcher,
    )
    if (searchResult) {
      const lyrics = await scrapeGeniusLyrics(searchResult.url, geniusLimiter, fetcher)
      if (lyrics) return { lyrics, source: 'genius', geniusUrl: searchResult.url }
    }
  } catch (error) {
    if (error instanceof GeniusAuthError || error instanceof RateLimitError) throw error
  }

  try {
    const lyrics = await fetchFromLrclib(song.title, song.artist, lrclibLimiter, fetcher)
    if (lyrics) return { lyrics, source: 'lrclib' }
  } catch (error) {
    if (error instanceof RateLimitError) throw error
  }

  return null
}

export function createCacheLookup(cache: LyricCache): (songId: string) => string | null {
  return (songId) => cache.getLyrics(songId)
}

export async function loadLyricCache(cachePath = DEFAULT_CACHE_DIR): Promise<LyricCache> {
  const cache = new LyricCache(cachePath)
  await cache.load()
  return cache
}

function deduplicateSongs(songs: SongInput[]): SongInput[] {
  const seen = new Map<string, SongInput>()
  for (const song of songs) {
    if (!seen.has(song.songId)) seen.set(song.songId, song)
  }
  return [...seen.values()]
}

function retryAfterSeconds(response: Response): number | null {
  const header = response.headers.get('retry-after')
  if (!header) return null
  const seconds = Number(header)
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
