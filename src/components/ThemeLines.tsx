import type { EChartsOption } from 'echarts'
import { useMemo } from 'react'
import type { ThemeAggregate, ThemeKey } from '~/lib/data'
import { themeLabels } from '~/lib/data'
import { EChart } from './EChart'

export function ThemeLines({ data }: Readonly<{ data: ThemeAggregate[] }>) {
  const themes = (Object.keys(themeLabels) as ThemeKey[]).filter((t) => t !== 'other')

  const option: EChartsOption = useMemo(
    () => ({
      animationDuration: 400,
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

  return <EChart option={option} className="chart" />
}
