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
      animationDuration: 400,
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
          name: 'No lyrics',
          type: 'bar',
          stack: 'coverage',
          data: years.map((y) => (totalByYear.get(y) ?? 0) - (classifiedByYear.get(y) ?? 0)),
          itemStyle: { opacity: 0.3, borderRadius: [2, 2, 0, 0] },
        },
      ],
    }
  }, [aggregates, totalByYear])

  return <EChart option={option} className="chart" />
}
