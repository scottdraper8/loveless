import { getAllPalettes, getSeriesColors } from '~/lib/chart-palettes'
import { useChartPalette } from '~/lib/useChartPalette'

export function PalettePicker() {
  const { paletteId, setPalette } = useChartPalette()
  const palettes = getAllPalettes()
  return (
    <div className="control-group">
      <span className="control-label">Colors</span>
      <div className="palette-picker">
        {palettes.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`palette-swatch ${paletteId === p.id ? 'active' : ''}`}
            onClick={() => setPalette(p.id)}
            aria-label={`${p.label} palette`}
            aria-pressed={paletteId === p.id}
          >
            {getSeriesColors(p).map((color) => (
              <span key={color} style={{ backgroundColor: color }} />
            ))}
          </button>
        ))}
      </div>
    </div>
  )
}
