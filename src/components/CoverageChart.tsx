// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import type { EChartsOption } from 'echarts'
import { useMemo } from 'react'
import type { ThemeAggregate } from '~/lib/data'
import { EChart } from './EChart'

interface CoverageChartProps {
  aggregates: ThemeAggregate[]
  totalByYear: Map<number, number>
}

export function CoverageChart({ aggregates, totalByYear }: Readonly<CoverageChartProps>) {
  const years = [...totalByYear.keys()].sort((a, b) => a - b)

  const option: EChartsOption = useMemo(() => {
    const classifiedByYear = new Map(aggregates.map((a) => [a.year, a.denominator]))

    return {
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
          const year = items[0].name
          const lines = items.map((item) => `${item.marker} ${item.seriesName}: ${item.value}`)
          return `<strong>${year}</strong><br/>${lines.join('<br/>')}`
        },
      },
      legend: { bottom: 0 },
      grid: { left: 48, right: 20, top: 16, bottom: 48 },
      xAxis: {
        type: 'category',
        data: years,
      },
      yAxis: {
        type: 'value',
        name: 'Songs',
        nameTextStyle: { padding: [0, 0, 0, -20] },
      },
      series: [
        {
          name: 'Classified',
          type: 'bar',
          stack: 'coverage',
          data: years.map((y) => classifiedByYear.get(y) ?? 0),
          itemStyle: { borderRadius: [0, 0, 0, 0] },
        },
        {
          name: 'Abstained / unclassified',
          type: 'bar',
          stack: 'coverage',
          data: years.map((y) => (totalByYear.get(y) ?? 0) - (classifiedByYear.get(y) ?? 0)),
          itemStyle: { opacity: 0.3, borderRadius: [2, 2, 0, 0] },
        },
      ],
    }
  }, [aggregates, totalByYear])

  return (
    <>
      <EChart
        option={option}
        label="Classified and unclassified chart observations by year, with a data table below"
      />
      <details>
        <summary>View coverage data table</summary>
        <table>
          <caption>Classified observations and chart observations by year</caption>
          <thead>
            <tr>
              <th scope="col">Year</th>
              <th scope="col">Classified</th>
              <th scope="col">Abstained or unclassified</th>
              <th scope="col">Total observations</th>
            </tr>
          </thead>
          <tbody>
            {years.map((year) => {
              const classified = aggregates.find((row) => row.year === year)?.denominator ?? 0
              const total = totalByYear.get(year) ?? classified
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
