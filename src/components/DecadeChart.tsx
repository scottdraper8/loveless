import type { EChartsOption } from 'echarts'
import { useMemo } from 'react'
import type { ThemeAggregate, ThemeKey } from '~/lib/data'
import { themeLabels } from '~/lib/data'
import { EChart } from './EChart'

export function DecadeChart({ data }: Readonly<{ data: ThemeAggregate[] }>) {
  const themes = Object.keys(themeLabels) as ThemeKey[]

  const option: EChartsOption = useMemo(() => {
    const decades = new Map<number, { count: number; totals: Record<ThemeKey, number> }>()
    for (const row of data) {
      const decade = Math.floor(row.year / 10) * 10
      const existing = decades.get(decade) ?? {
        count: 0,
        totals: { attraction: 0, dysfunction: 0, commitment: 0, lust: 0, other: 0 },
      }
      existing.count++
      for (const t of themes) existing.totals[t] += row[t]
      decades.set(decade, existing)
    }

    const labels = [...decades.keys()].sort((a, b) => a - b).map((d) => `${d}s`)
    const decadeKeys = [...decades.keys()].sort((a, b) => a - b)

    return {
      animationDuration: 400,
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        valueFormatter: (value: unknown) => `${(Number(value) * 100).toFixed(1)}%`,
      },
      legend: { bottom: 0 },
      grid: { left: 52, right: 20, top: 16, bottom: 48 },
      xAxis: {
        type: 'value',
        max: 1,
        axisLabel: { formatter: (v: number) => `${Math.round(v * 100)}%` },
      },
      yAxis: { type: 'category', data: labels },
      series: themes.map((t) => ({
        name: themeLabels[t],
        type: 'bar',
        stack: 'decade',
        data: decadeKeys.map((d) => {
          const entry = decades.get(d)!
          return entry.totals[t] / entry.count
        }),
        emphasis: { focus: 'series' },
      })),
    }
  }, [data])

  if (data.length < 3) return null

  return (
    <EChart
      option={option}
      style={{ width: '100%', height: Math.max(200, data.length * 4 + 120) }}
    />
  )
}
