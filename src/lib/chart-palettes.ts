import type { ThemeKey } from './data'

export const PALETTE_STORAGE_KEY = 'song-analysis-chart-palette'
export const PALETTE_IDS = ['editorial', 'warm', 'cool'] as const
export type PaletteId = (typeof PALETTE_IDS)[number]

export type ChartPalette = {
  id: PaletteId
  label: string
  colors: Record<ThemeKey, string>
}

const palettes: Record<PaletteId, ChartPalette> = {
  editorial: {
    id: 'editorial',
    label: 'Editorial',
    colors: {
      attraction: '#e07a5f',
      dysfunction: '#bc4749',
      commitment: '#587b7f',
      lust: '#9b5de5',
      other: '#a8a29e',
    },
  },
  warm: {
    id: 'warm',
    label: 'Warm',
    colors: {
      attraction: '#f4845f',
      dysfunction: '#c1121f',
      commitment: '#e9c46a',
      lust: '#f72585',
      other: '#ccc5b9',
    },
  },
  cool: {
    id: 'cool',
    label: 'Cool',
    colors: {
      attraction: '#48bfe3',
      dysfunction: '#5e60ce',
      commitment: '#56cfe1',
      lust: '#7209b7',
      other: '#94a3b8',
    },
  },
}

export function getPalette(id: PaletteId): ChartPalette {
  return palettes[id]
}

export function getAllPalettes(): ChartPalette[] {
  return PALETTE_IDS.map((id) => palettes[id])
}

const themeKeyOrder: ThemeKey[] = ['attraction', 'dysfunction', 'commitment', 'lust', 'other']

export function getSeriesColors(palette: ChartPalette): string[] {
  return themeKeyOrder.map((key) => palette.colors[key])
}
