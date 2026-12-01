// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { z } from 'zod'

export const themeSchema = z.enum(['attraction', 'dysfunction', 'commitment', 'lust', 'other'])

export const rawChartRecordSchema = z.object({
  source: z.string().min(1),
  chartType: z.enum(['weekly-hot-100', 'year-end-top-100']),
  chartDate: z.iso.date(),
  year: z.int().min(1958).max(2100),
  rank: z.int().positive(),
  weeksOnChart: z.int().nonnegative().optional(),
  title: z.string().min(1),
  artist: z.string().min(1),
  genre: z.string().min(1).optional(),
})

export const communityChartSongSchema = z
  .object({
    song: z.string().min(1),
    artist: z.string().min(1),
    this_week: z.int().min(1).max(100),
    last_week: z.int().min(1).max(100).nullable(),
    peak_position: z.int().min(1).max(100),
    weeks_on_chart: z.int().positive(),
  })
  .strict()

export const communityChartSchema = z
  .object({
    date: z.iso.date(),
    data: z.array(communityChartSongSchema),
  })
  .strict()

export const communityChartsSchema = z.array(communityChartSchema).min(1)

export const communityValidDatesSchema = z.array(z.iso.date()).min(1)

export const chartAppearanceSchema = z.object({
  source: z.string().min(1),
  chartType: z.enum(['weekly-hot-100', 'year-end-top-100']),
  chartDate: z.iso.date(),
  year: z.int().min(1958).max(2100),
  rank: z.int().positive(),
  weeksOnChart: z.int().nonnegative(),
  songId: z.string().min(1),
  title: z.string().min(1),
  artist: z.string().min(1),
  genre: z.string().min(1),
})

export const songAnalysisSchema = chartAppearanceSchema
  .extend({
    themeAttraction: z.number().min(0).max(1),
    themeDysfunction: z.number().min(0).max(1),
    themeCommitment: z.number().min(0).max(1),
    themeLust: z.number().min(0).max(1),
    themeOther: z.number().min(0).max(1),
    confidence: z.number().min(0).max(1),
    featureMethod: z.string().min(1),
    classificationVersion: z.string().min(1),
    classificationStatus: z.enum(['baseline', 'semantic-review', 'abstained']),
    provenance: z.string().min(1),
  })
  .superRefine((row, ctx) => {
    const total =
      row.themeAttraction +
      row.themeDysfunction +
      row.themeCommitment +
      row.themeLust +
      row.themeOther
    if (Math.abs(total - 1) > 1e-6) {
      ctx.addIssue({
        code: 'custom',
        message: `Theme scores must sum to 1 (received ${total})`,
        path: ['themeAttraction'],
      })
    }
  })

export const themeAggregateSchema = z.object({
  year: z.int(),
  denominator: z.int().nonnegative(),
  attraction: z.number().min(0).max(1),
  dysfunction: z.number().min(0).max(1),
  commitment: z.number().min(0).max(1),
  lust: z.number().min(0).max(1),
  other: z.number().min(0).max(1),
})

export const datasetSliceSummarySchema = z.object({
  aggregates: z.array(themeAggregateSchema),
  genres: z.array(z.string().min(1)),
  summary: z.object({
    rowCount: z.int().nonnegative(),
    yearCount: z.int().nonnegative(),
    averageConfidence: z.number().min(0).max(1),
    baselineCount: z.int().nonnegative(),
    semanticReviewCount: z.int().nonnegative(),
    abstainedCount: z.int().nonnegative(),
  }),
})

export const datasetSummarySchema = z.object({
  schemaVersion: z.literal(1),
  datasetVersion: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/),
  generatedAt: z.iso.datetime(),
  chartTypes: z.object({
    'weekly-hot-100': datasetSliceSummarySchema,
    'year-end-top-100': datasetSliceSummarySchema,
  }),
})

export const manifestSchema = z
  .object({
    schemaVersion: z.literal(1),
    status: z.literal('published'),
    datasetVersion: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/),
    generatedAt: z.iso.datetime(),
    rowCount: z.int().nonnegative(),
    yearRange: z.array(z.int()).max(2),
    sources: z.array(z.string().min(1)).min(1),
    sourceMetadata: z
      .array(
        z.object({
          url: z.string().url(),
          status: z.int().min(100).max(599),
          bytes: z.int().nonnegative(),
          sha256: z.string().regex(/^[a-f0-9]{64}$/),
          etag: z.string().nullable(),
          lastModified: z.string().nullable(),
        }),
      )
      .optional(),
    files: z
      .array(
        z.object({
          name: z.string().min(1),
          path: z.string().regex(/^releases\/[A-Za-z0-9][A-Za-z0-9._-]{0,127}\/[A-Za-z0-9._-]+$/),
          rows: z.int().nonnegative(),
          bytes: z.int().nonnegative(),
          sha256: z.string().regex(/^[a-f0-9]{64}$/),
        }),
      )
      .min(1),
    limitations: z.array(z.string()),
  })
  .superRefine((manifest, ctx) => {
    for (const file of manifest.files) {
      if (file.path !== `releases/${manifest.datasetVersion}/${file.name}`) {
        ctx.addIssue({
          code: 'custom',
          message: 'Manifest paths must use the dataset version and file name as the object key',
          path: ['files'],
        })
      }
    }
  })

export type ChartAppearanceInput = z.infer<typeof chartAppearanceSchema>
export type RawChartRecordInput = z.infer<typeof rawChartRecordSchema>
export type SongAnalysisInput = z.infer<typeof songAnalysisSchema>
export type DatasetManifest = z.infer<typeof manifestSchema>
export type DatasetSummary = z.infer<typeof datasetSummarySchema>
