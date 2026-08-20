import type { Theme } from './theme'

export type ChartChrome = {
  textColor: string
  axisLineColor: string
  splitLineColor: string
  tooltipBg: string
  tooltipBorder: string
  tooltipTextColor: string
}

const chrome: Record<Theme, ChartChrome> = {
  light: {
    textColor: '#475569',
    axisLineColor: '#cbd5e1',
    splitLineColor: '#e2e8f0',
    tooltipBg: 'rgba(255, 255, 255, 0.92)',
    tooltipBorder: '#cbd5e1',
    tooltipTextColor: '#1e293b',
  },
  dark: {
    textColor: '#94a3b8',
    axisLineColor: '#334155',
    splitLineColor: '#1e293b',
    tooltipBg: 'rgba(30, 41, 59, 0.95)',
    tooltipBorder: '#334155',
    tooltipTextColor: '#e2e8f0',
  },
  'high-contrast': {
    textColor: '#000000',
    axisLineColor: '#333333',
    splitLineColor: '#cccccc',
    tooltipBg: '#ffffff',
    tooltipBorder: '#000000',
    tooltipTextColor: '#000000',
  },
}

export function getChartChrome(theme: Theme): ChartChrome {
  return chrome[theme]
}
