// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import type { EChartsOption } from 'echarts'
import { useMemo, useRef } from 'react'
import type { ThemeAggregate, ThemeKey } from '~/lib/data'
import { themeLabels } from '~/lib/data'
import { EChart } from './EChart'

interface ThemeChartProps {
  data: ThemeAggregate[]
  onYearRangeChange?: (yearMin: number, yearMax: number) => void
}

export function ThemeChart({ data, onYearRangeChange }: Readonly<ThemeChartProps>) {
  const themes = Object.keys(themeLabels) as ThemeKey[]
  const years = data.map((row) => row.year)
  const callbackRef = useRef(onYearRangeChange)
  callbackRef.current = onYearRangeChange
  const yearsRef = useRef(years)
  yearsRef.current = years

  const option: EChartsOption = useMemo(
    () => ({
      animation: false,
      tooltip: {
        trigger: 'axis',
        valueFormatter: (value: unknown) => `${(Number(value) * 100).toFixed(1)}%`,
      },
      legend: { bottom: 0 },
      grid: { left: 48, right: 20, top: 20, bottom: 72 },
      xAxis: { type: 'category', boundaryGap: false, data: years },
      yAxis: {
        type: 'value',
        max: 1,
        axisLabel: { formatter: (value: number) => `${value * 100}%` },
      },
      dataZoom: [{ type: 'inside' }, { type: 'slider', bottom: 30, height: 16 }],
      series: themes.map((t) => ({
        name: themeLabels[t],
        type: 'line',
        stack: 'theme',
        smooth: true,
        symbol: 'none',
        areaStyle: { opacity: 0.82 },
        emphasis: { focus: 'series' },
        data: data.map((row) => row[t]),
      })),
    }),
    [data],
  )

  const onEvents = useMemo(
    () => ({
      datazoom: (params: unknown) => {
        const yrs = yearsRef.current
        if (!callbackRef.current || yrs.length === 0) return
        const p = params as { batch?: Array<{ start?: number; end?: number }> }
        const batch = p.batch?.[0]
        if (batch?.start != null && batch?.end != null) {
          const startIdx = Math.floor((batch.start / 100) * (yrs.length - 1))
          const endIdx = Math.ceil((batch.end / 100) * (yrs.length - 1))
          callbackRef.current(yrs[startIdx]!, yrs[endIdx]!)
        }
      },
    }),
    [],
  )

  return (
    <>
      <EChart
        option={option}
        label="Theme prevalence by year, with a data table below"
        onEvents={onEvents}
      />
      <details>
        <summary>View theme prevalence data table</summary>
        <table>
          <caption>Theme prevalence by year</caption>
          <thead>
            <tr>
              <th scope="col">Year</th>
              <th scope="col">Observations</th>
              {themes.map((t) => (
                <th scope="col" key={t}>
                  {themeLabels[t]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((row) => (
              <tr key={row.year}>
                <th scope="row">{row.year}</th>
                <td>{row.denominator}</td>
                {themes.map((t) => (
                  <td key={t}>{(row[t] * 100).toFixed(1)}%</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  )
}
