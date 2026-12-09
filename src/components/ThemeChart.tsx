// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import type { EChartsOption } from 'echarts'
import { useMemo, useRef } from 'react'
import { THEMES, type ThemeAggregate, themeLabels } from '~/lib/data'
import { EChart } from './EChart'

interface ThemeChartProps {
  data: ThemeAggregate[]
  onYearRangeChange?: (yearMin: number, yearMax: number) => void
}

/**
 * Themes are independent labels, so series are drawn as separate lines rather
 * than a stacked composition that would imply the shares add up to one.
 */
export function ThemeChart({ data, onYearRangeChange }: Readonly<ThemeChartProps>) {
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
      legend: { bottom: 0, type: 'scroll' },
      grid: { left: 48, right: 20, top: 20, bottom: 96 },
      xAxis: { type: 'category', boundaryGap: false, data: years },
      yAxis: {
        type: 'value',
        max: 1,
        axisLabel: { formatter: (value: number) => `${value * 100}%` },
      },
      dataZoom: [{ type: 'inside' }, { type: 'slider', bottom: 54, height: 16 }],
      series: THEMES.map((theme) => ({
        name: themeLabels[theme],
        type: 'line',
        smooth: true,
        symbol: 'none',
        lineStyle: { width: 2 },
        emphasis: { focus: 'series' },
        data: data.map((row) => row.prevalence[theme]),
      })),
    }),
    [data],
  )

  const onEvents = useMemo(
    () => ({
      datazoom: (params: unknown) => {
        const values = yearsRef.current
        if (!callbackRef.current || values.length === 0) return
        const payload = params as { batch?: Array<{ start?: number; end?: number }> }
        const batch = payload.batch?.[0]
        if (batch?.start != null && batch?.end != null) {
          const startIndex = Math.floor((batch.start / 100) * (values.length - 1))
          const endIndex = Math.ceil((batch.end / 100) * (values.length - 1))
          callbackRef.current(values[startIndex]!, values[endIndex]!)
        }
      },
    }),
    [],
  )

  return (
    <>
      <EChart
        option={option}
        label="Share of classified songs carrying each theme by year, with a data table below"
        onEvents={onEvents}
      />
      <details>
        <summary>View theme prevalence data table</summary>
        <table>
          <caption>Share of classified observations carrying each theme, by year</caption>
          <thead>
            <tr>
              <th scope="col">Year</th>
              <th scope="col">Classified</th>
              <th scope="col">Chart records</th>
              {THEMES.map((theme) => (
                <th scope="col" key={theme}>
                  {themeLabels[theme]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((row) => (
              <tr key={row.year}>
                <th scope="row">{row.year}</th>
                <td>{row.classified}</td>
                <td>{row.total}</td>
                {THEMES.map((theme) => (
                  <td key={theme}>
                    {row.classified === 0
                      ? '—'
                      : `${(row.prevalence[theme] * 100).toFixed(1)}%`}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  )
}
