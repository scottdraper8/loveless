// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { z } from 'zod'

export const dashboardSearchSchema = z.object({
  chartType: z.enum(['weekly-hot-100', 'year-end-top-100']).optional(),
  genre: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[\p{L}\p{N} .&'()/-]+$/u)
    .optional(),
})
