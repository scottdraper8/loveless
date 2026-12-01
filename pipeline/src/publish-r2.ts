// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { createR2S3Adapter, localCandidateRoot, publishLocalCandidate } from './r2-publisher'

/** Trusted manual CLI. It never runs from a request or browser-facing route. */
async function main(): Promise<void> {
  // U08's production workflow supplies these as protected environment values;
  // no credential is stored in this repository or passed to the Worker.
  const accountId = requiredEnv('CLOUDFLARE_ACCOUNT_ID')
  const bucketName = requiredEnv('R2_BUCKET_NAME')
  const accessKeyId = requiredEnv('R2_ACCESS_KEY_ID')
  const secretAccessKey = requiredEnv('R2_SECRET_ACCESS_KEY')
  const rightsRecordPath = process.env.LOVELESS_RIGHTS_RECORD

  const manifest = await publishLocalCandidate({
    adapter: createR2S3Adapter({ accountId, bucketName, accessKeyId, secretAccessKey }),
    dataDirectory: localCandidateRoot(),
    rightsRecordPath,
  })
  process.stdout.write(
    `Published dataset ${manifest.datasetVersion} (${manifest.rowCount} rows).\n`,
  )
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
