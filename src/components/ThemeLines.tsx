// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import type { EChartsOption } from 'echarts'
import { useMemo } from 'react'
import type { ThemeAggregate, ThemeKey } from '~/lib/data'
import { themeLabels } from '~/lib/data'
import { EChart } from './EChart'

export function ThemeLines({ data }: Readonly<{ data: ThemeAggregate[] }>) {
  const themes = (Object.keys(themeLabels) as ThemeKey[]).filter((t) => t !== 'other')

  const option: EChartsOption = useMemo(
    () => ({
      animation: false,
      tooltip: {
        trigger: 'axis',
        valueFormatter: (value: unknown) => `${(Number(value) * 100).toFixed(1)}%`,
      },
      legend: { bottom: 0 },
      grid: { left: 48, right: 20, top: 16, bottom: 48 },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: data.map((row) => row.year),
      },
      yAxis: {
        type: 'value',
        axisLabel: { formatter: (value: number) => `${Math.round(value * 100)}%` },
      },
      series: themes.map((t) => ({
        name: themeLabels[t],
        type: 'line',
        smooth: true,
        symbol: 'none',
        lineStyle: { width: 2 },
        emphasis: { focus: 'series' },
        data: data.map((row) => row[t]),
      })),
    }),
    [data],
  )

  return (
    <>
      <EChart option={option} label="Individual theme trends, with a data table below" />
      <details>
        <summary>View theme trend data table</summary>
        <table>
          <caption>Individual theme scores by year</caption>
          <thead>
            <tr>
              <th scope="col">Year</th>
              {themes.map((theme) => (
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
                {themes.map((theme) => (
                  <td key={theme}>{(row[theme] * 100).toFixed(1)}%</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  )
}
