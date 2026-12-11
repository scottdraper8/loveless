// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { existsSync } from 'node:fs'

/**
 * Loads the local `.env` for trusted pipeline runs. CI and the deployed Worker
 * supply their own environment, so a missing file is not an error.
 */
export function loadLocalEnv(): void {
  if (!existsSync('.env')) return
  process.loadEnvFile('.env')
}
