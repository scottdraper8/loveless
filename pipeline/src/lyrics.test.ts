// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { artistAgrees, extractGeniusLyrics, LyricLibrary } from './lyrics'

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  )
})

async function cacheDir(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'loveless-lyrics-'))
  temporaryDirectories.push(directory)
  return directory
}

const song = { songId: 'song-1', title: 'First Light', artist: 'The Paper Satellites' }

const getRecord = {
  id: 11,
  trackName: 'First Light',
  artistName: 'The Paper Satellites',
  instrumental: false,
  plainLyrics: 'We met in June\nand stayed together',
}

describe('lyric acquisition', () => {
  it('stores an exact LRCLIB match with its provenance', async () => {
    const fetcher = (async (input: URL | RequestInfo) => {
      const url = input instanceof Request ? input.url : input.toString()
      if (url.startsWith('https://lrclib.net/api/get')) return Response.json(getRecord)
      throw new Error(`Unexpected request: ${url}`)
    }) as typeof fetch

    const library = await LyricLibrary.open({ cacheDir: await cacheDir(), fetcher, delayMs: 0 })
    const summary = await library.acquire([song])

    expect(summary.counts.found).toBe(1)
    expect(summary.bySource.lrclib).toBe(1)
    expect(library.getText(song.songId)).toContain('We met in June')
    expect(library.getEvidence(song.songId)).toMatchObject({
      status: 'found',
      source: 'lrclib',
      matchQuality: 'exact',
    })
  })

  it('records an ambiguous match instead of guessing between recordings', async () => {
    const fetcher = (async (input: URL | RequestInfo) => {
      const url = input instanceof Request ? input.url : input.toString()
      if (url.startsWith('https://lrclib.net/api/get')) return new Response(null, { status: 404 })
      if (url.startsWith('https://lrclib.net/api/search')) {
        return Response.json([
          getRecord,
          { ...getRecord, id: 12, artistName: 'The Paper Satellites feat. Someone' },
        ])
      }
      throw new Error(`Unexpected request: ${url}`)
    }) as typeof fetch

    const library = await LyricLibrary.open({ cacheDir: await cacheDir(), fetcher, delayMs: 0 })
    const summary = await library.acquire([song])

    expect(summary.counts.ambiguous).toBe(1)
    expect(library.getText(song.songId)).toBeNull()
    expect(library.getEvidence(song.songId)?.status).toBe('ambiguous')
  })

  it('falls back to Lyrics.ovh when LRCLIB and Genius have no text', async () => {
    const fetcher = (async (input: URL | RequestInfo) => {
      const url = input instanceof Request ? input.url : input.toString()
      if (url.startsWith('https://lrclib.net/')) return new Response(null, { status: 404 })
      if (url.startsWith('https://api.genius.com/search'))
        return Response.json({ response: { hits: [] } })
      if (url.startsWith('https://api.lyrics.ovh/')) {
        return Response.json({ lyrics: 'We met in June\nand stayed together' })
      }
      throw new Error(`Unexpected request: ${url}`)
    }) as typeof fetch

    const library = await LyricLibrary.open({
      cacheDir: await cacheDir(),
      fetcher,
      delayMs: 0,
      geniusToken: 'token',
    })
    const summary = await library.acquire([song])

    expect(summary.counts.found).toBe(1)
    expect(summary.bySource['lyrics-ovh']).toBe(1)
    expect(library.getText(song.songId)).toContain('We met in June')
  })

  it('records instrumentals without storing text', async () => {
    const fetcher = (async () =>
      Response.json({ ...getRecord, instrumental: true, plainLyrics: null })) as typeof fetch
    const library = await LyricLibrary.open({ cacheDir: await cacheDir(), fetcher, delayMs: 0 })

    await library.acquire([song])

    expect(library.getEvidence(song.songId)?.status).toBe('instrumental')
    expect(library.getText(song.songId)).toBeNull()
  })

  it('falls back to Genius and extracts lyric containers', async () => {
    const html =
      '<html><body><div data-lyrics-container="true"><div>We met in June<br/>and stayed together</div></div></body></html>'
    const fetcher = (async (input: URL | RequestInfo) => {
      const url = input instanceof Request ? input.url : input.toString()
      if (url.startsWith('https://lrclib.net/')) return new Response(null, { status: 404 })
      if (url.startsWith('https://api.genius.com/search')) {
        return Response.json({
          response: {
            hits: [
              {
                result: {
                  id: 5,
                  title: 'First Light',
                  url: 'https://genius.com/first-light-lyrics',
                  primary_artist: { name: 'The Paper Satellites' },
                },
              },
            ],
          },
        })
      }
      if (url === 'https://genius.com/first-light-lyrics') return new Response(html)
      throw new Error(`Unexpected request: ${url}`)
    }) as typeof fetch

    const library = await LyricLibrary.open({
      cacheDir: await cacheDir(),
      fetcher,
      geniusToken: 'test-token',
      delayMs: 0,
    })
    await library.acquire([song])

    expect(library.getEvidence(song.songId)).toMatchObject({
      status: 'found',
      source: 'genius',
      matchQuality: 'verified-search',
    })
    expect(library.getText(song.songId)).toBe('We met in June\nand stayed together')
  })

  it('stops using Genius after the provider blocks its lyric pages', async () => {
    const requested: string[] = []
    const fetcher = (async (input: URL | RequestInfo) => {
      const url = input instanceof Request ? input.url : input.toString()
      requested.push(url)
      if (url.startsWith('https://lrclib.net/')) return new Response(null, { status: 404 })
      if (url.startsWith('https://api.genius.com/search')) {
        return Response.json({
          response: {
            hits: [
              {
                result: {
                  id: 9,
                  title: 'First Light',
                  url: 'https://genius.com/first-light-lyrics',
                  primary_artist: { name: 'The Paper Satellites' },
                },
              },
            ],
          },
        })
      }
      if (url.startsWith('https://genius.com/')) return new Response('blocked', { status: 403 })
      if (url.startsWith('https://api.lyrics.ovh/')) {
        return Response.json({ lyrics: 'Fallback text' })
      }
      throw new Error(`Unexpected request: ${url}`)
    }) as typeof fetch

    const library = await LyricLibrary.open({
      cacheDir: await cacheDir(),
      fetcher,
      geniusToken: 'token',
      delayMs: 0,
    })
    await library.acquire([song])
    expect(library.getEvidence(song.songId)?.source).toBe('lyrics-ovh')

    requested.length = 0
    await library.acquire([
      { songId: 'song-2', title: 'Second Light', artist: 'The Paper Satellites' },
    ])

    expect(requested.some((url) => url.includes('genius.com'))).toBe(false)
    expect(library.getEvidence('song-2')?.source).toBe('lyrics-ovh')
  })

  it('records a provider outage instead of aborting the run', async () => {
    const fetcher = (async () => {
      throw new Error('network down')
    }) as typeof fetch
    const library = await LyricLibrary.open({ cacheDir: await cacheDir(), fetcher, delayMs: 0 })

    const summary = await library.acquire([song])

    expect(summary.counts.error).toBe(1)
    expect(library.getEvidence(song.songId)?.error).toContain('network down')
  })

  it('resumes from the cache without any network request', async () => {
    const directory = await cacheDir()
    const fetcher = (async () => Response.json(getRecord)) as typeof fetch
    const first = await LyricLibrary.open({ cacheDir: directory, fetcher, delayMs: 0 })
    await first.acquire([song])

    const offline = (async (input: URL | RequestInfo) => {
      throw new Error(`Network should not be used: ${String(input)}`)
    }) as typeof fetch
    const second = await LyricLibrary.open({ cacheDir: directory, fetcher: offline, delayMs: 0 })
    const summary = await second.acquire([song])

    expect(summary.skippedFromCache).toBe(1)
    expect(summary.networkRequests).toBe(0)
    expect(second.getText(song.songId)).toContain('stayed together')
  })
})

describe('matching helpers', () => {
  it('accepts a collaboration credit but rejects a different artist', () => {
    expect(artistAgrees('The Paper Satellites feat. Someone', 'The Paper Satellites')).toBe(true)
    expect(artistAgrees('A Different Band', 'The Paper Satellites')).toBe(false)
  })

  it('handles nested lyric containers and entity escapes', () => {
    const html =
      '<div data-lyrics-container="true"><div>I&#x27;m here<br/><span>and I won\u0027t go</span></div></div>'
    expect(extractGeniusLyrics(html)).toBe("I'm here\nand I won't go")
    expect(extractGeniusLyrics('<div>no lyrics</div>')).toBeNull()
  })
})
