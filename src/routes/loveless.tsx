import { createFileRoute, Link, Outlet } from '@tanstack/react-router'
import { ThemePicker } from '~/components/ThemePicker'
import { ThemeProvider } from '~/lib/ThemeProvider'
import { ChartPaletteProvider } from '~/lib/useChartPalette'
import { getDatasetManifest } from '~/server/dataset'

export const Route = createFileRoute('/loveless')({
  loader: () => getDatasetManifest(),
  component: LovelessLayout,
})

function LovelessLayout() {
  return (
    <ThemeProvider>
      <ChartPaletteProvider>
        <nav className="navbar glass-surface">
          <Link to="/loveless" className="navbar-brand">
            Loveless
          </Link>
          <div className="navbar-controls">
            <ThemePicker />
          </div>
        </nav>
        <main className="main-content">
          <Outlet />
        </main>
      </ChartPaletteProvider>
    </ThemeProvider>
  )
}
