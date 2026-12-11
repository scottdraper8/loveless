// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { z } from 'zod'

/**
 * Chart bases:
 * - `weekly-hot-100`: one row per song per weekly chart.
 * - `annual-snapshot`: one row per song per year at the song's best rank that year.
 *   This is not Billboard's official year-end chart, which the source does not
 *   publish, and must never be described as one.
 */
export const chartTypeSchema = z.enum(['weekly-hot-100', 'annual-snapshot'])

/** Independent relationship theme labels. A song may carry several or none. */
export const themeNameSchema = z.enum([
  'attraction',
  'affection',
  'commitment',
  'longing',
  'conflict',
  'breakup',
  'bereavement',
  'desire',
  'sexual-content',
  'other',
])

export const songScopeSchema = z.enum([
  'romantic',
  'sexual',
  'family',
  'friendship',
  'other',
  'uncertain',
])

export const toneSchema = z.enum(['positive', 'negative', 'mixed', 'neutral', 'unknown'])

export const judgmentStatusSchema = z.enum([
  'classified',
  'instrumental',
  'no-source',
  'ambiguous-match',
  'error',
])

export const matchQualitySchema = z.enum(['exact', 'verified-search', 'ambiguous', 'none'])

export const evidenceSourceSchema = z.enum(['lrclib', 'genius', 'lyrics-ovh', 'none'])

export const rawChartRecordSchema = z.object({
  source: z.string().min(1),
  chartType: chartTypeSchema,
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
  chartType: chartTypeSchema,
  chartDate: z.iso.date(),
  year: z.int().min(1958).max(2100),
  rank: z.int().positive(),
  weeksOnChart: z.int().nonnegative(),
  songId: z.string().min(1),
  title: z.string().min(1),
  artist: z.string().min(1),
  genre: z.string().min(1),
})

/**
 * One judged chart observation. Theme labels are independent booleans and
 * their probabilities are per-label model estimates. They are deliberately not
 * required to sum to one, and they are not calibrated song-level probabilities.
 */
export const songAnalysisSchema = chartAppearanceSchema
  .extend({
    songScope: songScopeSchema,
    tone: toneSchema,
    labelAttraction: z.boolean(),
    labelAffection: z.boolean(),
    labelCommitment: z.boolean(),
    labelLonging: z.boolean(),
    labelConflict: z.boolean(),
    labelBreakup: z.boolean(),
    labelBereavement: z.boolean(),
    labelDesire: z.boolean(),
    labelSexualContent: z.boolean(),
    labelOther: z.boolean(),
    probAttraction: z.number().min(0).max(1),
    probAffection: z.number().min(0).max(1),
    probCommitment: z.number().min(0).max(1),
    probLonging: z.number().min(0).max(1),
    probConflict: z.number().min(0).max(1),
    probBreakup: z.number().min(0).max(1),
    probBereavement: z.number().min(0).max(1),
    probDesire: z.number().min(0).max(1),
    probSexualContent: z.number().min(0).max(1),
    probOther: z.number().min(0).max(1),
    judgmentStatus: judgmentStatusSchema,
    matchQuality: matchQualitySchema,
    evidenceSource: evidenceSourceSchema,
    judgmentModel: z.string().min(1),
    rubricVersion: z.string().min(1),
    weakestProbability: z.number().min(0).max(1),
    provenance: z.string().min(1),
  })
  .superRefine((row, ctx) => {
    const labels = [
      row.labelAttraction,
      row.labelAffection,
      row.labelCommitment,
      row.labelLonging,
      row.labelConflict,
      row.labelBreakup,
      row.labelBereavement,
      row.labelDesire,
      row.labelSexualContent,
      row.labelOther,
    ]
    if (row.judgmentStatus !== 'classified' && labels.some(Boolean)) {
      ctx.addIssue({
        code: 'custom',
        message: 'An unclassified row must not carry theme labels',
        path: ['judgmentStatus'],
      })
    }
    if (row.judgmentStatus === 'classified' && row.evidenceSource === 'none') {
      ctx.addIssue({
        code: 'custom',
        message: 'A classified row must name its evidence source',
        path: ['evidenceSource'],
      })
    }
  })

export const themePrevalenceSchema = z.record(themeNameSchema, z.number().min(0).max(1))

export const themeAggregateSchema = z.object({
  year: z.int(),
  classified: z.int().nonnegative(),
  total: z.int().nonnegative(),
  prevalence: themePrevalenceSchema,
  meanProbability: themePrevalenceSchema,
})

export const judgmentStatusCountsSchema = z.record(judgmentStatusSchema, z.int().nonnegative())

export const datasetSliceSummarySchema = z.object({
  aggregates: z.array(themeAggregateSchema),
  genres: z.array(z.string().min(1)),
  summary: z.object({
    rowCount: z.int().nonnegative(),
    yearCount: z.int().nonnegative(),
    classifiedCount: z.int().nonnegative(),
    statusCounts: judgmentStatusCountsSchema,
    matchCounts: z.record(matchQualitySchema, z.int().nonnegative()),
    meanWeakestProbability: z.number().min(0).max(1),
    labelPrevalence: themePrevalenceSchema,
  }),
})

export const datasetSummarySchema = z.object({
  schemaVersion: z.literal(2),
  datasetVersion: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/),
  generatedAt: z.iso.datetime(),
  rubricVersion: z.string().min(1),
  judgmentModel: z.string().min(1),
  chartTypes: z.object({
    'weekly-hot-100': datasetSliceSummarySchema,
    'annual-snapshot': datasetSliceSummarySchema,
  }),
})

export const manifestSchema = z
  .object({
    schemaVersion: z.literal(2),
    status: z.literal('published'),
    datasetVersion: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/),
    generatedAt: z.iso.datetime(),
    rowCount: z.int().nonnegative(),
    yearRange: z.array(z.int()).max(2),
    sources: z.array(z.string().min(1)).min(1),
    rubricVersion: z.string().min(1),
    judgmentModel: z.string().min(1),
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
export type ThemeName = z.infer<typeof themeNameSchema>
export type JudgmentStatus = z.infer<typeof judgmentStatusSchema>
export type MatchQuality = z.infer<typeof matchQualitySchema>
export type EvidenceSource = z.infer<typeof evidenceSourceSchema>
export type SongScope = z.infer<typeof songScopeSchema>
export type Tone = z.infer<typeof toneSchema>
export type ChartType = z.infer<typeof chartTypeSchema>
