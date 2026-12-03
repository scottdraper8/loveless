// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest'
import { loadDatasetState } from './dataset-state'

describe('dashboard release state', () => {
  it('keeps the dashboard explicitly closed when no private R2 binding is available', async () => {
    await expect(loadDatasetState(undefined)).resolves.toEqual({
      status: 'closed',
      message: 'No analytical dataset is currently published.',
    })
  })
})
