// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import type { EChartsOption } from 'echarts'
import { useMemo } from 'react'
import { THEMES, type ThemeAggregate, type ThemeShares, themeLabels } from '~/lib/data'
import { EChart } from './EChart'

/**
 * Decades are combined from yearly counts weighted by the number of classified
 * observations, so a sparse year cannot outweigh a dense one.
 */
function decadeShares(data: ThemeAggregate[]): Array<{ decade: number; shares: ThemeShares }> {
  const decades = new Map<number, { classified: number; sums: ThemeShares }>()
  for (const row of data) {
    const decade = Math.floor(row.year / 10) * 10
    const entry = decades.get(decade) ?? {
      classified: 0,
      sums: Object.fromEntries(THEMES.map((theme) => [theme, 0])) as ThemeShares,
    }
    entry.classified += row.classified
    for (const theme of THEMES) entry.sums[theme] += row.prevalence[theme] * row.classified
    decades.set(decade, entry)
  }
  return [...decades.entries()]
    .sort(([left], [right]) => left - right)
    .map(([decade, entry]) => ({
      decade,
      shares: Object.fromEntries(
        THEMES.map((theme) => [
          theme,
          entry.classified === 0 ? 0 : entry.sums[theme] / entry.classified,
        ]),
      ) as ThemeShares,
    }))
}

export function DecadeChart({ data }: Readonly<{ data: ThemeAggregate[] }>) {
  const shares = useMemo(() => decadeShares(data), [data])

  const option: EChartsOption = useMemo(
    () => ({
      animation: false,
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        valueFormatter: (value: unknown) => `${(Number(value) * 100).toFixed(1)}%`,
      },
      legend: { bottom: 0, type: 'scroll' },
      grid: { left: 52, right: 20, top: 16, bottom: 96 },
      xAxis: {
        type: 'value',
        max: 1,
        axisLabel: { formatter: (value: number) => `${Math.round(value * 100)}%` },
      },
      yAxis: { type: 'category', data: shares.map((entry) => `${entry.decade}s`) },
      series: THEMES.map((theme) => ({
        name: themeLabels[theme],
        type: 'bar',
        data: shares.map((entry) => entry.shares[theme]),
        emphasis: { focus: 'series' },
      })),
    }),
    [shares],
  )

  if (data.length < 3) return <p>At least three years of data are needed for this comparison.</p>

  return (
    <>
      <EChart
        option={option}
        label="Share of classified songs carrying each theme by decade, with a data table below"
      />
      <details>
        <summary>View decade data table</summary>
        <table>
          <caption>Share of classified observations carrying each theme, by decade</caption>
          <thead>
            <tr>
              <th scope="col">Decade</th>
              {THEMES.map((theme) => (
                <th scope="col" key={theme}>
                  {themeLabels[theme]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shares.map((entry) => (
              <tr key={entry.decade}>
                <th scope="row">{entry.decade}s</th>
                {THEMES.map((theme) => (
                  <td key={theme}>{(entry.shares[theme] * 100).toFixed(1)}%</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  )
}
