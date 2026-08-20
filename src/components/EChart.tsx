import type { EChartsOption } from 'echarts'
import { useEffect, useRef, useState } from 'react'
import { getSeriesColors } from '~/lib/chart-palettes'
import { getChartChrome } from '~/lib/chart-theme'
import { ensureEchartsSetup } from '~/lib/echarts-setup'
import { useTheme } from '~/lib/ThemeProvider'
import { useChartPalette } from '~/lib/useChartPalette'

ensureEchartsSetup()

interface EChartProps {
  option: EChartsOption
  className?: string
  style?: React.CSSProperties
  onEvents?: Record<string, (params: unknown) => void>
}

function applyAxisTheme(axis: unknown, chrome: ReturnType<typeof getChartChrome>): unknown {
  const mergeOne = (a: unknown) => {
    const obj = typeof a === 'object' && a ? (a as Record<string, unknown>) : {}
    const existingLabel = typeof obj.axisLabel === 'object' && obj.axisLabel ? obj.axisLabel : {}
    const existingSplit = typeof obj.splitLine === 'object' && obj.splitLine ? obj.splitLine : {}
    return {
      ...obj,
      axisLine: { lineStyle: { color: chrome.axisLineColor } },
      axisLabel: { ...existingLabel, color: chrome.textColor },
      splitLine: { ...existingSplit, lineStyle: { color: chrome.splitLineColor } },
    }
  }
  return Array.isArray(axis) ? axis.map(mergeOne) : mergeOne(axis)
}

function applyThemeColors(
  option: EChartsOption,
  chrome: ReturnType<typeof getChartChrome>,
  seriesColors: string[],
): EChartsOption {
  return {
    ...option,
    color: seriesColors,
    textStyle: { color: chrome.textColor },
    ...(option.legend != null && {
      legend: {
        ...(typeof option.legend === 'object' && !Array.isArray(option.legend)
          ? option.legend
          : {}),
        textStyle: { color: chrome.textColor },
      },
    }),
    ...(option.xAxis != null && {
      xAxis: applyAxisTheme(option.xAxis, chrome) as EChartsOption['xAxis'],
    }),
    ...(option.yAxis != null && {
      yAxis: applyAxisTheme(option.yAxis, chrome) as EChartsOption['yAxis'],
    }),
    tooltip: {
      ...(typeof option.tooltip === 'object' ? option.tooltip : {}),
      backgroundColor: chrome.tooltipBg,
      borderColor: chrome.tooltipBorder,
      borderWidth: 1,
      borderRadius: 8,
      padding: [8, 12],
      textStyle: { color: chrome.tooltipTextColor, fontSize: 13 },
      extraCssText:
        'backdrop-filter: blur(16px) saturate(120%); box-shadow: 0 4px 16px rgba(0,0,0,0.25);',
    },
  }
}

export function EChart({ option, className, style, onEvents }: EChartProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<import('echarts/core').ECharts | null>(null)
  const roRef = useRef<ResizeObserver | null>(null)
  const { theme } = useTheme()
  const { palette } = useChartPalette()
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const tryInit = async () => {
      if (chartRef.current || container.clientWidth === 0) return
      const { init } = await import('echarts/core')
      chartRef.current = init(container)
      setReady(true)
    }

    void tryInit()

    const ro = new ResizeObserver(() => {
      if (chartRef.current) chartRef.current.resize()
      else void tryInit()
    })
    ro.observe(container)
    roRef.current = ro

    return () => {
      ro.disconnect()
      roRef.current = null
      chartRef.current?.dispose()
      chartRef.current = null
    }
  }, [])

  useEffect(() => {
    const chart = chartRef.current
    if (!ready || !chart || chart.isDisposed()) return

    const chrome = getChartChrome(theme)
    const colors = getSeriesColors(palette)
    chart.setOption(applyThemeColors(option, chrome, colors), {
      replaceMerge: ['series'],
    })
  }, [theme, option, ready, palette])

  useEffect(() => {
    const chart = chartRef.current
    if (!ready || !chart || !onEvents) return

    const entries = Object.entries(onEvents)
    for (const [event, handler] of entries) chart.on(event, handler)
    return () => {
      for (const [event, handler] of entries) chart.off(event, handler)
    }
  }, [onEvents, ready])

  return <div ref={containerRef} className={className ?? 'chart'} style={style} />
}
