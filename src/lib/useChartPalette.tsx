import { createContext, type ReactNode, useContext, useEffect, useState } from 'react'
import {
  type ChartPalette,
  getPalette,
  PALETTE_IDS,
  PALETTE_STORAGE_KEY,
  type PaletteId,
} from './chart-palettes'

type PaletteContextValue = {
  paletteId: PaletteId
  palette: ChartPalette
  setPalette: (id: PaletteId) => void
}

const PaletteContext = createContext<PaletteContextValue>({
  paletteId: 'editorial',
  palette: getPalette('editorial'),
  setPalette: () => {},
})

function resolvepalette(): PaletteId {
  if (typeof window === 'undefined') return 'editorial'
  const stored = localStorage.getItem(PALETTE_STORAGE_KEY)
  if (stored && PALETTE_IDS.includes(stored as PaletteId)) return stored as PaletteId
  return 'editorial'
}

export function ChartPaletteProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [paletteId, setPaletteId] = useState<PaletteId>('editorial')

  useEffect(() => {
    setPaletteId(resolvepalette())
  }, [])

  const setPalette = (id: PaletteId) => {
    setPaletteId(id)
    localStorage.setItem(PALETTE_STORAGE_KEY, id)
  }

  return (
    <PaletteContext value={{ paletteId, palette: getPalette(paletteId), setPalette }}>
      {children}
    </PaletteContext>
  )
}

export function useChartPalette(): PaletteContextValue {
  return useContext(PaletteContext)
}
