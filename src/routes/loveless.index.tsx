// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { CoverageChart } from '~/components/CoverageChart'
import { DecadeChart } from '~/components/DecadeChart'
import { SongRows } from '~/components/SongRows'
import { ThemeChart } from '~/components/ThemeChart'
import { ThemeLines } from '~/components/ThemeLines'
import { dashboardSearchSchema } from '~/lib/dashboard-search'
import type { DatasetSnapshot, SongRow } from '~/lib/data'
import { type DatasetFilters, getSongDataset } from '~/lib/duckdb'
import { Route as LovelessRoute } from './loveless'

export const Route = createFileRoute('/loveless/')({
  validateSearch: dashboardSearchSchema,
  component: Dashboard,
  head: () => ({
    meta: [
      { title: 'Loveless' },
      { name: 'description', content: 'Relationship themes in Billboard Hot 100 history.' },
    ],
  }),
})

function Dashboard() {
  const dataset = LovelessRoute.useLoaderData()
  const search = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const [snapshotState, setSnapshotState] = useState<{
    key: string
    value: DatasetSnapshot
  } | null>(null)
  const [songRowsState, setSongRowsState] = useState<{ key: string; value: SongRow[] } | null>(null)
  const [coverage, setCoverage] = useState<Map<number, number>>(new Map())
  const [errorState, setErrorState] = useState<{ key: string; value: string } | null>(null)
  const [loading, setLoading] = useState(false)
  const requestId = useRef(0)
  const chartType = search.chartType ?? 'year-end-top-100'
  const genre = search.genre ?? 'all'
  const releaseKey = dataset.status === 'published' ? dataset.datasetVersion : 'closed'
  const filterKey = `${releaseKey}:${chartType}:${genre}`
  const error = errorState?.key === filterKey ? errorState.value : null
  const snapshot = snapshotState?.key === filterKey ? snapshotState.value : null
  const songRows = songRowsState?.key === filterKey ? songRowsState.value : []
  const baseSummary = dataset.status === 'published' ? dataset.summary.chartTypes[chartType] : null

  const setFilters = (next: Partial<typeof search>) => {
    void navigate({ search: (current) => ({ ...current, ...next }) })
  }

  const loadDetail = useCallback(
    async (filters: DatasetFilters, includeCharts = false) => {
      if (dataset.status !== 'published') return
      const request = ++requestId.current
      setLoading(true)
      setErrorState(null)
      try {
        const db = await getSongDataset(dataset.assetPath)
        if (includeCharts) {
          const [result, cov] = await Promise.all([db.query(filters), db.queryCoverage(filters)])
          if (request === requestId.current) {
            setSnapshotState({ key: filterKey, value: result })
            setSongRowsState({ key: filterKey, value: result.rows })
            setCoverage(cov)
          }
        } else {
          const rows = await db.queryRows(filters)
          if (request === requestId.current) setSongRowsState({ key: filterKey, value: rows })
        }
      } catch (reason) {
        if (request === requestId.current) {
          setErrorState({
            key: filterKey,
            value: reason instanceof Error ? reason.message : 'The dataset could not be read.',
          })
        }
      } finally {
        if (request === requestId.current) setLoading(false)
      }
    },
    [dataset, filterKey],
  )

  useEffect(() => {
    requestId.current += 1
    setSnapshotState(null)
    setSongRowsState(null)
    setCoverage(new Map())
    setErrorState(null)
    if (genre !== 'all') void loadDetail({ chartType, genre }, true)
  }, [chartType, genre, loadDetail])

  const aggregates =
    snapshot?.aggregates ?? (genre === 'all' ? (baseSummary?.aggregates ?? []) : [])
  const summary = snapshot?.summary ?? (genre === 'all' ? baseSummary?.summary : undefined)
  const genres = baseSummary?.genres ?? []
  const yearRange = aggregates.length
    ? `${aggregates[0].year}–${aggregates.at(-1)?.year}`
    : dataset.status === 'published' && dataset.yearRange.length === 2
      ? `${dataset.yearRange[0]}–${dataset.yearRange.at(-1)}`
      : 'not available'

  if (dataset.status === 'closed') {
    return (
      <main>
        <h1>Loveless</h1>
        <p>Relationship themes in Billboard Hot 100 history.</p>
        <section aria-labelledby="release-status">
          <h2 id="release-status">No analytical dataset is available</h2>
          <p>{dataset.message}</p>
          <p>
            The chart pipeline does not yet connect song text to theme judgments. Charts and song
            details will appear after the data pipeline produces a validated release.
          </p>
        </section>
        <p>
          <a href="/loveless/methodology">Read the methodology</a>
        </p>
      </main>
    )
  }

  return (
    <main>
      <h1>Relationship themes in Billboard Hot 100 history</h1>
      <p>
        Current coverage: {yearRange}. This is descriptive evidence, not a measure of culture or
        causation.
      </p>
      <form aria-label="Chart filters">
        <label>
          Chart basis{' '}
          <select
            value={chartType}
            onChange={(event) =>
              setFilters({ chartType: event.target.value as typeof chartType, genre: undefined })
            }
          >
            <option value="year-end-top-100">Year-end songs</option>
            <option value="weekly-hot-100">Weekly chart appearances</option>
          </select>
        </label>{' '}
        <label>
          Genre{' '}
          <select
            value={genre}
            onChange={(event) =>
              setFilters({ genre: event.target.value === 'all' ? undefined : event.target.value })
            }
          >
            <option value="all">All genres</option>
            {genres.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
      </form>

      <p>
        {chartType === 'weekly-hot-100'
          ? 'Weekly view weights each chart appearance, so songs with longer chart runs contribute more observations.'
          : 'Year-end view counts a song once per year, using its highest-ranked chart entry.'}
      </p>
      <p>
        The lexical baseline produces heuristic scores, not validated semantic labels or calibrated
        probabilities. Missing or unclear evidence is abstained from and shown in coverage counts.
      </p>

      {summary && (
        <p>
          {(summary.rowCount - summary.abstainedCount).toLocaleString()} classified observations out
          of {summary.rowCount.toLocaleString()}; {summary.abstainedCount.toLocaleString()}{' '}
          abstentions.
        </p>
      )}
      {error && (
        <p role="alert">
          {error} Detail reads require byte-range support; the full file will not be downloaded as a
          fallback.
        </p>
      )}
      {loading && <p role="status">Loading filtered results…</p>}

      {aggregates.length > 0 ? (
        <>
          <section aria-labelledby="theme-prevalence">
            <h2 id="theme-prevalence">Theme prevalence by year</h2>
            <p>
              Each yearly value is a share of classified observations. The table provides the same
              values as the chart.
            </p>
            <ThemeChart
              data={aggregates}
              onYearRangeChange={(yearMin, yearMax) => {
                void loadDetail({ chartType, genre, yearMin, yearMax })
              }}
            />
          </section>
          <section aria-labelledby="theme-trends">
            <h2 id="theme-trends">Individual theme trends</h2>
            <ThemeLines data={aggregates} />
          </section>
          <section aria-labelledby="coverage">
            <h2 id="coverage">Chart coverage</h2>
            {snapshot ? (
              <CoverageChart aggregates={aggregates} totalByYear={coverage} />
            ) : (
              <p>
                Load the detailed breakdown to compare classified songs with all chart appearances.
              </p>
            )}
          </section>
          <section aria-labelledby="decades">
            <h2 id="decades">Theme composition by decade</h2>
            <DecadeChart data={aggregates} />
          </section>
          <section aria-labelledby="songs">
            <h2 id="songs">Song details</h2>
            <p>
              Song-level rows load only when requested and are read from the private dataset using
              HTTP byte ranges.
            </p>
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadDetail({ chartType, genre }, true)}
            >
              Load detailed breakdown
            </button>
            <SongRows rows={songRows} />
          </section>
        </>
      ) : (
        <p role="status">No observations match this filter.</p>
      )}

      <p>
        <a href="/loveless/methodology">Methodology and limitations</a>
      </p>
    </main>
  )
}
