// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { env } from 'cloudflare:workers'
import { createFileRoute } from '@tanstack/react-router'
import { handleLovelessDataRequest, type PrivateR2Bucket } from '~/server/r2-data'

type WorkerEnvironment = { DATA?: PrivateR2Bucket }

export const Route = createFileRoute('/loveless/data/$')({
  server: {
    handlers: {
      GET: ({ request }) =>
        handleLovelessDataRequest(request, (env as unknown as WorkerEnvironment).DATA),
      HEAD: ({ request }) =>
        handleLovelessDataRequest(request, (env as unknown as WorkerEnvironment).DATA),
    },
  },
})
