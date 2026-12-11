// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { loadLocalEnv } from './load-env'
import { createR2S3Adapter, rollbackPublishedRelease } from './r2-publisher'

loadLocalEnv()

async function main(): Promise<void> {
  const datasetVersion = process.argv[2]
  if (!datasetVersion) throw new Error('Usage: pnpm pipeline:rollback-r2 <dataset-version>')
  const accountId = requiredEnv('CLOUDFLARE_ACCOUNT_ID')
  const bucketName = requiredEnv('R2_BUCKET_NAME')
  const accessKeyId = requiredEnv('R2_ACCESS_KEY_ID')
  const secretAccessKey = requiredEnv('R2_SECRET_ACCESS_KEY')
  const manifest = await rollbackPublishedRelease({
    adapter: createR2S3Adapter({ accountId, bucketName, accessKeyId, secretAccessKey }),
    datasetVersion,
  })
  process.stdout.write(`Restored dataset ${manifest.datasetVersion} (${manifest.rowCount} rows).\n`)
}

function requiredEnv(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`Missing required publisher environment variable: ${name}`)
  return value
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
  process.exitCode = 1
})
