import { createRootRoute, HeadContent, Link, Outlet, Scripts } from '@tanstack/react-router'
import { ThemePicker } from '~/components/ThemePicker'
import { ThemeProvider } from '~/lib/ThemeProvider'
import { ChartPaletteProvider } from '~/lib/useChartPalette'
import { getDatasetManifest } from '~/server/dataset'
import appCss from '~/styles/app.css?url'

export const Route = createRootRoute({
  loader: () => getDatasetManifest(),
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'Degeneracy Tracker' },
      {
        name: 'description',
        content: 'Relationship themes in Billboard Hot 100 history.',
      },
    ],
    links: [{ rel: 'stylesheet', href: appCss }],
  }),
  component: RootDocument,
  notFoundComponent: () => (
    <main className="main-content">
      <h1>Page not found</h1>
      <Link to="/">Back to dashboard</Link>
    </main>
  ),
})

function RootDocument() {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <ThemeProvider>
          <ChartPaletteProvider>
            <MeshBackground />
            <nav className="navbar glass-surface">
              <Link to="/" className="navbar-brand">
                Degeneracy Tracker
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
        <Scripts />
      </body>
    </html>
  )
}

function MeshBackground() {
  return (
    <div className="mesh-bg" aria-hidden="true">
      <div className="mesh-blob mesh-blob-1" />
      <div className="mesh-blob mesh-blob-2" />
      <div className="mesh-blob mesh-blob-3" />
    </div>
  )
}
