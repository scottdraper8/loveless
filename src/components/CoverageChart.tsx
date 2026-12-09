// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import type { EChartsOption } from 'echarts'
import { useMemo } from 'react'
import type { ThemeAggregate } from '~/lib/data'
import { EChart } from './EChart'

interface CoverageChartProps {
  aggregates: ThemeAggregate[]
  totalByYear: Map<number, { total: number; classified: number }>
}

export function CoverageChart({ aggregates, totalByYear }: Readonly<CoverageChartProps>) {
  const years = [...totalByYear.keys()].sort((left, right) => left - right)
  const classifiedByYear = new Map(aggregates.map((row) => [row.year, row.classified]))
  const totalFor = (year: number) =>
    totalByYear.get(year)?.total ?? classifiedByYear.get(year) ?? 0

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
          data: years.map((year) => classifiedByYear.get(year) ?? 0),
        },
        {
          name: 'Not judged (no source, ambiguous, instrumental, error)',
          type: 'bar',
          stack: 'coverage',
          data: years.map(
            (year) => totalFor(year) - (classifiedByYear.get(year) ?? 0),
          ),
          itemStyle: { opacity: 0.3 },
        },
      ],
    }),
    [aggregates, totalByYear],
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
            {years.map((year) => {
              const classified = classifiedByYear.get(year) ?? 0
              const total = totalFor(year)
              return (
                <tr key={year}>
                  <th scope="row">{year}</th>
                  <td>{classified}</td>
                  <td>{Math.max(0, total - classified)}</td>
                  <td>{total}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </details>
    </>
  )
}
