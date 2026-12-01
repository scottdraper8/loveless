// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import type { EChartsOption } from 'echarts'
import { useEffect, useRef } from 'react'

type ChartEvents = Record<string, (params: unknown) => void>

interface EChartProps {
  option: EChartsOption
  label: string
  onEvents?: ChartEvents
}

export function EChart({ option, label, onEvents }: Readonly<EChartProps>) {
  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<import('echarts/core').ECharts | null>(null)
  const optionRef = useRef(option)
  const eventsRef = useRef(onEvents)
  optionRef.current = option
  eventsRef.current = onEvents

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    let active = true
    let observer: ResizeObserver | undefined
    const handlers = new Map<string, (params: unknown) => void>()
    void (async () => {
      const [{ ensureEchartsSetup }, { init }] = await Promise.all([
        import('~/lib/echarts-setup'),
        import('echarts/core'),
      ])
      ensureEchartsSetup()
      if (!active) return
      const chart = init(container)
      chartRef.current = chart
      chart.setOption(optionRef.current)
      observer = new ResizeObserver(() => chart.resize())
      observer.observe(container)
      for (const [event, handler] of Object.entries(eventsRef.current ?? {})) {
        handlers.set(event, handler)
        chart.on(event, handler)
      }
    })()
    return () => {
      active = false
      observer?.disconnect()
      for (const [event, handler] of handlers) chartRef.current?.off(event, handler)
      chartRef.current?.dispose()
      chartRef.current = null
    }
  }, [])

  useEffect(() => {
    chartRef.current?.setOption(option, { replaceMerge: ['series'] })
  }, [option])

  return <div ref={containerRef} className="loveless-chart" role="img" aria-label={label} />
}
