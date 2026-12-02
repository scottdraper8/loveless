// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

// The WASM binary is larger than Cloudflare Workers' per-asset limit. Keep the
// version pinned here until the production R2 self-hosting gate is configured.
const duckDbVersion = '1.29.0'
const duckDbCdnRoot = `https://cdn.jsdelivr.net/npm/@duckdb/duckdb-wasm@${duckDbVersion}/dist`
const duckDbLocalRoot = '/vendor/duckdb'

export const duckDbBundle = {
  mainModule: import.meta.env.DEV
    ? `${duckDbLocalRoot}/duckdb-mvp.wasm`
    : `${duckDbCdnRoot}/duckdb-mvp.wasm`,
  mainWorker: `${duckDbLocalRoot}/duckdb-browser-mvp.worker.js`,
  pthreadWorker: undefined,
}
