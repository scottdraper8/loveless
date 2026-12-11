// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { z } from 'zod'
import { THEMES } from './data'

export const dashboardSearchSchema = z.object({
  chartType: z.enum(['weekly-hot-100', 'annual-snapshot']).optional(),
  genre: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[\p{L}\p{N} .&'()/-]+$/u)
    .optional(),
  theme: z.enum(THEMES).optional(),
  year: z.coerce.number().int().min(1958).max(2100).optional(),
  song: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[A-Za-z0-9-]+$/)
    .optional(),
})
