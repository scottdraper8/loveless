import { createServerFn } from '@tanstack/react-start'
import type { DatasetSummaryAsset } from '~/lib/data'
import generatedManifest from '../../public/data/manifest.json'
import generatedSummary from '../../public/data/summary.json'

export type DatasetManifestSummary = {
  datasetVersion: string
  generatedAt: string
  source: string
  status: 'fixture' | 'published'
  assetPath: string
  yearRange: number[]
  limitations: string[]
  summary: DatasetSummaryAsset
}

type GeneratedManifest = {
  status: 'fixture' | 'published'
  datasetVersion: string
  generatedAt: string
  yearRange: number[]
  sources: string[]
  limitations: string[]
}

/**
 * The pipeline generates the manifest and summary before the application
 * bundle is built. Keeping this metadata in the server loader means the
 * dashboard and the published assets share one dataset version and source
 * declaration.
 */
export const getDatasetManifest = createServerFn({ method: 'GET' }).handler(
  (): DatasetManifestSummary => {
    const manifest = generatedManifest as GeneratedManifest
    const summary = generatedSummary as DatasetSummaryAsset
    return {
      datasetVersion: manifest.datasetVersion,
      generatedAt: manifest.generatedAt,
      source: manifest.sources.join(', '),
      status: manifest.status,
      assetPath: '/data/song_analysis.parquet',
      yearRange: manifest.yearRange,
      limitations: manifest.limitations,
      summary,
    }
  },
)
