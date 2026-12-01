import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { z } from 'zod'
import { CoverageChart } from '~/components/CoverageChart'
import { DecadeChart } from '~/components/DecadeChart'
import { GlassSelect } from '~/components/GlassSelect'
import { KpiTile } from '~/components/KpiTile'
import { NeuToggle, type NeuToggleOption } from '~/components/NeuToggle'
import { PalettePicker } from '~/components/PalettePicker'
import { SongRows } from '~/components/SongRows'
import { ThemeChart } from '~/components/ThemeChart'
import { ThemeLines } from '~/components/ThemeLines'
import {
  type DatasetSliceSummary,
  type DatasetSnapshot,
  type SongRow,
  type ThemeAggregate,
  type ThemeKey,
  themeLabels,
} from '~/lib/data'
import { type DatasetFilters, getSongDataset } from '~/lib/duckdb'
import { Route as LovelessRoute } from './loveless'

type ChartTypeKey = 'year-end-top-100' | 'weekly-hot-100'

const searchSchema = z.object({
  chartType: z.enum(['weekly-hot-100', 'year-end-top-100']).optional(),
  genre: z.string().optional(),
})

const DATASET_OPTIONS: NeuToggleOption<ChartTypeKey>[] = [
  { value: 'year-end-top-100', label: 'Year-end' },
  { value: 'weekly-hot-100', label: 'Weekly' },
]

export const Route = createFileRoute('/loveless/')({
  validateSearch: searchSchema,
  component: Dashboard,
  head: () => ({
    meta: [
      { title: 'Loveless' },
      { name: 'description', content: 'Relationship themes in Billboard Hot 100 history.' },
    ],
  }),
})

function Dashboard() {
  const manifest = LovelessRoute.useLoaderData()
  const search = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const [snapshot, setSnapshot] = useState<DatasetSnapshot | null>(null)
  const [songRows, setSongRows] = useState<SongRow[]>([])
  const [coverage, setCoverage] = useState<Map<number, number>>(new Map())
  const [error, setError] = useState<string | null>(null)
  const chartType = search.chartType ?? 'year-end-top-100'
  const genre = search.genre ?? 'all'
  const baseSummary: DatasetSliceSummary = manifest.summary.chartTypes[chartType]
  const yearRangeRef = useRef<{ min?: number; max?: number }>({})

  const setFilters = (next: Partial<typeof search>) => {
    void navigate({ search: (current) => ({ ...current, ...next }) })
  }

  useEffect(() => {
    let cancelled = false
    setSnapshot(null)
    setSongRows([])
    setError(null)
    yearRangeRef.current = {}
    void getSongDataset()
      .then(async (dataset) => {
        const [result, cov] = await Promise.all([
          dataset.query({ chartType, genre }),
          dataset.queryCoverage({ chartType, genre }),
        ])
        if (!cancelled) {
          setSnapshot(result)
          setSongRows(result.rows)
          setCoverage(cov)
        }
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : 'Dataset query failed')
      })
    return () => {
      cancelled = true
    }
  }, [chartType, genre])

  const refreshSongs = useCallback((filters: DatasetFilters) => {
    void getSongDataset()
      .then((dataset) => dataset.queryRows(filters))
      .then(setSongRows)
      .catch(() => {})
  }, [])

  const onYearRangeChange = useCallback(
    (yearMin: number, yearMax: number) => {
      yearRangeRef.current = { min: yearMin, max: yearMax }
      refreshSongs({ chartType, genre, yearMin, yearMax })
    },
    [chartType, genre, refreshSongs],
  )

  const summary = snapshot?.summary ?? (genre === 'all' ? baseSummary.summary : null)
  const aggregates = snapshot?.aggregates ?? (genre === 'all' ? baseSummary.aggregates : [])
  const genres = snapshot?.genres ?? baseSummary.genres
  const latest = aggregates.at(-1)
  const hasThemeEvidence = aggregates.some((row) => row.denominator > 0)
  const evidenceCount = summary ? summary.rowCount - summary.abstainedCount : 0
  const yearRange =
    aggregates.length > 0
      ? `${aggregates[0].year}–${aggregates.at(-1)?.year}`
      : manifest.yearRange.length === 2
        ? `${manifest.yearRange[0]}–${manifest.yearRange[1]}`
        : ''

  const genreOptions = [
    { value: 'all', label: 'All genres' },
    ...genres.map((g) => ({ value: g, label: g })),
  ]

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Degeneracy Tracker</h1>
          <p>Relationship themes in Billboard Hot 100 lyrics, {yearRange}</p>
        </div>
        <div className="page-header-controls">
          <NeuToggle
            options={DATASET_OPTIONS}
            value={chartType}
            onChange={(v) => setFilters({ chartType: v, genre: 'all' })}
            ariaLabel="Dataset"
          />
        </div>
      </div>

      <section className="controls-bar glass-surface" aria-label="Filters">
        <div className="control-group">
          <span className="control-label">Genre</span>
          <GlassSelect
            options={genreOptions}
            value={genre}
            onChange={(v) => setFilters({ genre: v })}
          />
        </div>
        <PalettePicker />
      </section>

      {error && (
        <div className="glass-surface panel" style={{ marginBottom: '0.75rem' }}>
          <div className="song-rows-error">{error}</div>
        </div>
      )}

      {summary && (
        <>
          <section className="kpi-row">
            <KpiTile
              label="Songs classified"
              value={evidenceCount.toLocaleString()}
              detail={`of ${summary.rowCount.toLocaleString()} total`}
            />
            <KpiTile label="Years" value={summary.yearCount.toString()} detail={yearRange} />
            <KpiTile
              label="Top theme"
              value={latest && hasThemeEvidence ? topTheme(latest) : 'N/A'}
              detail={hasThemeEvidence ? 'latest year' : 'no evidence'}
            />
            <KpiTile
              label="Coverage"
              value={
                summary.rowCount === 0
                  ? '0%'
                  : `${Math.round((evidenceCount / summary.rowCount) * 100)}%`
              }
              detail={`${summary.abstainedCount.toLocaleString()} without lyrics`}
            />
          </section>

          {hasThemeEvidence && (
            <>
              <section className="glass-surface panel">
                <div className="panel-header">
                  <div className="panel-title">Theme prevalence over time</div>
                  <span className="panel-subtitle">Drag to zoom &middot; songs update below</span>
                </div>
                <ThemeChart data={aggregates} onYearRangeChange={onYearRangeChange} />
              </section>

              <section className="console-grid">
                <div className="glass-surface panel">
                  <div className="panel-title">Individual theme trends</div>
                  <div className="panel-subtitle">Unstacked — actual values per theme</div>
                  <ThemeLines data={aggregates} />
                </div>

                <div className="glass-surface panel">
                  <div className="panel-title">Lyric coverage by year</div>
                  <div className="panel-subtitle">Classified songs vs total chart appearances</div>
                  <CoverageChart aggregates={aggregates} totalByYear={coverage} />
                </div>
              </section>

              <section className="console-grid">
                <div className="glass-surface panel">
                  <div className="panel-title">Theme composition by decade</div>
                  <DecadeChart data={aggregates} />
                </div>

                <div className="glass-surface panel">
                  <div className="panel-title">Top classified songs</div>
                  <SongRows rows={songRows} />
                </div>
              </section>
            </>
          )}

          {!hasThemeEvidence && (
            <section className="glass-surface panel">
              <div className="chart-empty" role="status">
                <strong>Theme prevalence unavailable</strong>
                <span>No authorized lyric evidence connected.</span>
              </div>
            </section>
          )}
        </>
      )}
    </>
  )
}

function topTheme(row: ThemeAggregate): string {
  const keys = Object.keys(themeLabels) as ThemeKey[]
  const sorted = keys.sort((a, b) => row[b] - row[a])
  return sorted[0] ? themeLabels[sorted[0]] : '—'
}
