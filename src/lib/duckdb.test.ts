// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  registerFileURL: vi.fn().mockRejectedValue(new Error('HTTP range request failed')),
  terminate: vi.fn(),
}))

vi.mock('@duckdb/duckdb-wasm', () => ({
  AsyncDuckDB: class {
    async instantiate() {}
    async registerFileURL(...args: unknown[]) {
      return mocks.registerFileURL(...args)
    }
    async terminate() {
      return mocks.terminate()
    }
  },
  ConsoleLogger: class {},
  DuckDBDataProtocol: { HTTP: 'http' },
}))

import { SongDataset } from './duckdb'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('DuckDB range reads', () => {
  it('fails a range registration without retrying the whole file', async () => {
    vi.stubGlobal('Worker', class {})
    const fetchSpy = vi.spyOn(globalThis, 'fetch')

    await expect(
      SongDataset.open('/loveless/data/releases/v1/song_analysis.parquet'),
    ).rejects.toThrow('byte-range reads')

    expect(mocks.registerFileURL).toHaveBeenCalledOnce()
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(mocks.terminate).toHaveBeenCalledOnce()
  })
})
