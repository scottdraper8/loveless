// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest'
import { sourceRightsRecordSchema } from './rights'

describe('source rights record schema', () => {
  it('rejects conflicting duplicate decisions for the same source', () => {
    expect(() =>
      sourceRightsRecordSchema.parse({
        schemaVersion: 1,
        sources: [
          {
            name: 'chart-source',
            status: 'permitted',
            evidenceUrl: 'https://example.test/rights',
            reviewedAt: '2026-01-01T00:00:00.000Z',
            permittedUses: ['acquire', 'transform', 'analyze', 'public-distribution'],
          },
          { name: 'chart-source', status: 'denied', permittedUses: [] },
        ],
      }),
    ).toThrow('Duplicate source rights entry')
  })

  it('rejects an empty rights registry', () => {
    expect(() => sourceRightsRecordSchema.parse({ schemaVersion: 1, sources: [] })).toThrow()
  })
})
