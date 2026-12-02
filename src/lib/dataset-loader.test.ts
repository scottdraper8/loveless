// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it, vi } from 'vitest'
import { createDatasetLoader } from './dataset-loader'

describe('versioned dataset loader', () => {
  it('reuses one connection per URL and opens a new release after the manifest changes', async () => {
    const open = vi.fn(async (url: string) => ({ url }))
    const load = createDatasetLoader(open)
    const releaseOne = '/loveless/data/releases/v1/song_analysis.parquet'
    const releaseTwo = '/loveless/data/releases/v2/song_analysis.parquet'

    const firstRead = await load(releaseOne)
    expect(await load(releaseOne)).toBe(firstRead)
    const secondRead = await load(releaseTwo)

    expect(secondRead).not.toBe(firstRead)
    expect(secondRead.url).toBe(releaseTwo)
    expect(open).toHaveBeenCalledTimes(2)
  })

  it('allows a failed URL to retry without retaining a rejected promise', async () => {
    const open = vi
      .fn()
      .mockRejectedValueOnce(new Error('range request failed'))
      .mockResolvedValue({ ok: true })
    const load = createDatasetLoader(open)
    const url = '/loveless/data/releases/v1/song_analysis.parquet'

    await expect(load(url)).rejects.toThrow('range request failed')
    await expect(load(url)).resolves.toEqual({ ok: true })
    expect(open).toHaveBeenCalledTimes(2)
  })
})
