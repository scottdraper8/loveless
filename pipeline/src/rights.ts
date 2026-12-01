// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { readFile } from 'node:fs/promises'
import { z } from 'zod'

export const sourceRightsRecordSchema = z
  .object({
    schemaVersion: z.literal(1),
    sources: z
      .array(
        z.object({
          name: z.string().min(1),
          status: z.enum(['unreviewed', 'denied', 'permitted']),
          evidenceUrl: z.string().url().optional(),
          reviewedAt: z.iso.datetime().optional(),
          permittedUses: z.array(
            z.enum(['acquire', 'transform', 'analyze', 'public-distribution']),
          ),
        }),
      )
      .min(1),
  })
  .superRefine((record, ctx) => {
    const names = new Set<string>()
    record.sources.forEach((source, index) => {
      if (names.has(source.name)) {
        ctx.addIssue({
          code: 'custom',
          message: `Duplicate source rights entry: ${source.name}`,
          path: ['sources', index, 'name'],
        })
      }
      names.add(source.name)
    })
  })

export type RightsRecord = z.infer<typeof sourceRightsRecordSchema>
export const defaultRightsRecordPath = 'pipeline/rights.json'

/** Missing or incomplete rights evidence is a closed gate. */
export async function assertSourceRights(
  sourceNames: readonly string[],
  requiredUses: readonly ('acquire' | 'transform' | 'analyze' | 'public-distribution')[],
  recordPath = defaultRightsRecordPath,
): Promise<void> {
  if (sourceNames.length === 0) {
    throw new Error('Source use blocked: at least one source must be named')
  }

  let record: RightsRecord
  try {
    record = sourceRightsRecordSchema.parse(JSON.parse(await readFile(recordPath, 'utf8')))
  } catch {
    throw new Error(`Source use blocked: no valid rights record at ${recordPath}`)
  }

  for (const name of [...new Set(sourceNames)]) {
    const source = record.sources.find((candidate) => candidate.name === name)
    if (
      !source ||
      source.status !== 'permitted' ||
      !source.evidenceUrl ||
      !source.reviewedAt ||
      !requiredUses.every((use) => source.permittedUses.includes(use))
    ) {
      throw new Error(`Source use blocked: rights for source "${name}" are not documented`)
    }
  }
}

export function assertPublicationRights(sourceNames: readonly string[], recordPath?: string) {
  return assertSourceRights(
    sourceNames,
    ['acquire', 'transform', 'analyze', 'public-distribution'],
    recordPath,
  )
}
