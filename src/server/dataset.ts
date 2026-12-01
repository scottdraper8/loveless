import { env } from 'cloudflare:workers'
import { createServerFn } from '@tanstack/react-start'
import { loadDatasetState } from './dataset-state'
import type { PrivateR2Bucket } from './r2-data'

type WorkerEnvironment = { DATA?: PrivateR2Bucket }

export const getDatasetManifest = createServerFn({ method: 'GET' }).handler(() =>
  loadDatasetState((env as unknown as WorkerEnvironment).DATA),
)
