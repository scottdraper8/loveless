// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { CoverageChart } from '~/components/CoverageChart'
import { DecadeChart } from '~/components/DecadeChart'
import { SongRows } from '~/components/SongRows'
import { ThemeChart } from '~/components/ThemeChart'
import { dashboardSearchSchema } from '~/lib/dashboard-search'
import {
  type ChartType,
  chartTypeLabels,
  type DatasetSnapshot,
  type SongRow,
  THEMES,
  themeLabels,
} from '~/lib/data'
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
  const [coverage, setCoverage] = useState<Map<number, { total: number; classified: number }>>(
    new Map(),
  )
  const [errorState, setErrorState] = useState<{ key: string; value: string } | null>(null)
  const [loading, setLoading] = useState(false)
  const requestId = useRef(0)
  const chartType: ChartType = search.chartType ?? 'annual-snapshot'
  const genre = search.genre ?? 'all'
  const theme = search.theme
  const releaseKey = dataset.status === 'published' ? dataset.datasetVersion : 'closed'
  const filterKey = `${releaseKey}:${chartType}:${genre}:${theme ?? 'all'}:${search.year ?? 'all'}`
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
          const [result, coverageRows] = await Promise.all([
            db.query(filters),
            db.queryCoverage(filters),
          ])
          if (request === requestId.current) {
            setSnapshotState({ key: filterKey, value: result })
            setSongRowsState({ key: filterKey, value: result.rows })
            setCoverage(coverageRows)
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
    if (genre !== 'all' || theme || search.year) {
      void loadDetail({ chartType, genre, theme, yearMin: search.year, yearMax: search.year })
    }
  }, [chartType, genre, theme, search.year, loadDetail])

  const aggregates =
    snapshot?.aggregates ?? (genre === 'all' && !theme ? (baseSummary?.aggregates ?? []) : [])
  const summary =
    snapshot?.summary ?? (genre === 'all' && !theme ? baseSummary?.summary : undefined)
  const genres = baseSummary?.genres ?? []
  const yearRange = aggregates.length
    ? `${aggregates[0]!.year}–${aggregates.at(-1)?.year}`
    : dataset.status === 'published' && dataset.yearRange.length === 2
      ? `${dataset.yearRange[0]}–${dataset.yearRange.at(-1)}`
      : 'not available'
  const years = aggregates.map((row) => row.year)

  if (dataset.status === 'closed') {
    return (
      <main>
        <h1>Loveless</h1>
        <p>Relationship themes in Billboard Hot 100 history.</p>
        <section aria-labelledby="release-status">
          <h2 id="release-status">No validated dataset is published</h2>
          <p>{dataset.message}</p>
          <p>
            The dashboard shows nothing rather than unverified numbers. A release appears once the
            pipeline has judged song lyrics and the release has passed validation.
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
        Release {dataset.datasetVersion}, covering {yearRange}. Rubric {dataset.rubricVersion},
        judged with {dataset.judgmentModel}. These are descriptive counts of the released records,
        not a measure of culture or causation.
      </p>
      <form aria-label="Chart filters">
        <label>
          Chart basis{' '}
          <select
            value={chartType}
            onChange={(event) =>
              setFilters({ chartType: event.target.value as ChartType, genre: undefined })
            }
          >
            {(Object.keys(chartTypeLabels) as ChartType[]).map((value) => (
              <option key={value} value={value}>
                {chartTypeLabels[value]}
              </option>
            ))}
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
        </label>{' '}
        <label>
          Theme{' '}
          <select
            value={theme ?? ''}
            onChange={(event) =>
              setFilters({
                theme: event.target.value
                  ? (event.target.value as (typeof THEMES)[number])
                  : undefined,
              })
            }
          >
            <option value="">All themes</option>
            {THEMES.map((value) => (
              <option key={value} value={value}>
                {themeLabels[value]}
              </option>
            ))}
          </select>
        </label>{' '}
        <label>
          Year{' '}
          <select
            value={search.year ?? ''}
            onChange={(event) =>
              setFilters({ year: event.target.value ? Number(event.target.value) : undefined })
            }
          >
            <option value="">All years</option>
            {years.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </label>
      </form>

      <p>
        {chartType === 'weekly-hot-100'
          ? 'The weekly basis counts every chart appearance, so a long chart run contributes more observations.'
          : "The annual basis counts each song once in each year from that year's final weekly chart. It is not Billboard's official year-end chart, which this source does not publish."}
      </p>
      <p>
        Themes are independent labels: a song can carry several at once, so shares do not add to
        100%. Shares use only judged songs; unjudged records are counted separately. Model
        probabilities are per-question estimates, not calibrated probabilities.
      </p>

      {summary && (
        <p>
          {summary.classifiedCount.toLocaleString()} judged chart records out of{' '}
          {summary.rowCount.toLocaleString()};{' '}
          {(summary.rowCount - summary.classifiedCount).toLocaleString()} without usable evidence.
          {theme ? ' The song list below is filtered by the selected theme.' : ''}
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
              Each value is the share of judged observations carrying that theme. Zoom the chart to
              load a matching song list.
            </p>
            <ThemeChart
              data={aggregates}
              onYearRangeChange={(yearMin, yearMax) => {
                void loadDetail({ chartType, genre, theme, yearMin, yearMax })
              }}
            />
          </section>
          <section aria-labelledby="coverage">
            <h2 id="coverage">Evidence coverage</h2>
            {snapshot ? (
              <CoverageChart aggregates={aggregates} totalByYear={coverage} />
            ) : (
              <p>
                Filter by genre or theme to compare judged records with all chart records for each
                year.
              </p>
            )}
          </section>
          <section aria-labelledby="decades">
            <h2 id="decades">Theme prevalence by decade</h2>
            <DecadeChart data={aggregates} />
          </section>
          <section aria-labelledby="songs">
            <h2 id="songs">Song evidence</h2>
            <p>
              Song rows are read from the private dataset with HTTP byte ranges and link to the
              evidence for each song.
            </p>
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadDetail({ chartType, genre, theme }, true)}
            >
              Load song list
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
