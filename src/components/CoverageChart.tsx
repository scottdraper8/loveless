// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import type { EChartsOption } from 'echarts'
import { useMemo } from 'react'
import type { ThemeAggregate } from '~/lib/data'
import { EChart } from './EChart'

interface CoverageChartProps {
  aggregates: ThemeAggregate[]
}

/**
 * The aggregate query already returns the judged count and the total record
 * count for each year, so coverage needs no second query and cannot disagree
 * with the prevalence chart it sits beside.
 */
export function CoverageChart({ aggregates }: Readonly<CoverageChartProps>) {
  const rows = useMemo(
    () => [...aggregates].sort((left, right) => left.year - right.year),
    [aggregates],
  )
  const years = rows.map((row) => row.year)
  const judged = rows.map((row) => row.classified)
  const unjudged = rows.map((row) => Math.max(0, row.total - row.classified))

  const option: EChartsOption = useMemo(
    () => ({
      animation: false,
      tooltip: {
        trigger: 'axis',
        formatter: (params: unknown) => {
          const items = params as Array<{
            name: string
            value: number
            seriesName: string
            marker: string
          }>
          if (!items?.length) return ''
          const year = items[0]!.name
          return `<strong>${year}</strong><br/>${items
            .map((item) => `${item.marker} ${item.seriesName}: ${item.value}`)
            .join('<br/>')}`
        },
      },
      legend: { bottom: 0 },
      grid: { left: 48, right: 20, top: 16, bottom: 48 },
      xAxis: { type: 'category', data: years },
      yAxis: { type: 'value', name: 'Chart records' },
      series: [
        {
          name: 'Judged',
          type: 'bar',
          stack: 'coverage',
          data: judged,
        },
        {
          name: 'Not judged (no source, ambiguous, instrumental, error)',
          type: 'bar',
          stack: 'coverage',
          data: unjudged,
          itemStyle: { opacity: 0.3 },
        },
      ],
    }),
    [judged, unjudged, years],
  )

  return (
    <>
      <EChart
        option={option}
        label="Judged and unjudged chart records by year, with a data table below"
      />
      <details>
        <summary>View coverage data table</summary>
        <table>
          <caption>Judged and unjudged chart records by year</caption>
          <thead>
            <tr>
              <th scope="col">Year</th>
              <th scope="col">Judged</th>
              <th scope="col">Not judged</th>
              <th scope="col">Chart records</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={row.year}>
                <th scope="row">{row.year}</th>
                <td>{row.classified}</td>
                <td>{unjudged[index]}</td>
                <td>{row.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  )
}
