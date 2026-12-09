// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { datasetSummarySchema, manifestSchema } from '../../pipeline/src/schema'
import type { DatasetSummaryAsset } from '../lib/data'
import { handleLovelessDataRequest, type PrivateR2Bucket } from './r2-data'

type PublishedDataset = {
  status: 'published'
  datasetVersion: string
  generatedAt: string
  source: string
  assetPath: string
  yearRange: number[]
  limitations: string[]
  rubricVersion: string
  judgmentModel: string
  summary: DatasetSummaryAsset
}

export type DatasetState = PublishedDataset | { status: 'closed'; message: string }

/** Read the same allowlisted objects served by /loveless/data; absent release stays closed. */
export async function loadDatasetState(bucket: PrivateR2Bucket | undefined): Promise<DatasetState> {
  try {
    const manifestResponse = await handleLovelessDataRequest(
      new Request('https://projects.scottdraper.io/loveless/data/manifest.json'),
      bucket,
    )
    if (!manifestResponse.ok) {
      return { status: 'closed', message: 'No analytical dataset is currently published.' }
    }

    const manifest = manifestSchema.parse(await manifestResponse.json())
    const summaryFile = manifest.files.find((file) => file.name === 'summary.json')
    const parquetFile = manifest.files.find((file) => file.name === 'song_analysis.parquet')
    if (!summaryFile || !parquetFile) throw new Error('The active dataset is incomplete.')

    const summaryResponse = await handleLovelessDataRequest(
      new Request(`https://projects.scottdraper.io/loveless/data/${summaryFile.path}`),
      bucket,
    )
    if (!summaryResponse.ok) throw new Error('The active dataset summary is unavailable.')
    const summary = datasetSummarySchema.parse(await summaryResponse.json())
    if (summary.datasetVersion !== manifest.datasetVersion) {
      throw new Error('The active dataset summary does not match its manifest.')
    }

    return {
      status: 'published',
      datasetVersion: manifest.datasetVersion,
      generatedAt: manifest.generatedAt,
      source: manifest.sources.join(', '),
      assetPath: `/loveless/data/${parquetFile.path}`,
      yearRange: manifest.yearRange,
      limitations: manifest.limitations,
      rubricVersion: manifest.rubricVersion,
      judgmentModel: manifest.judgmentModel,
      summary,
    }
  } catch {
    return { status: 'closed', message: 'The published dataset could not be verified.' }
  }
}
