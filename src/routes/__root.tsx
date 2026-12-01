// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import '../styles/app.scss'
import { createRootRoute, HeadContent, Link, Outlet, Scripts } from '@tanstack/react-router'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'Projects directory' },
      { name: 'description', content: 'A directory of personal projects.' },
    ],
  }),
  component: RootDocument,
  notFoundComponent: NotFound,
})

function RootDocument() {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <Outlet />
        <footer>
          <p>
            Copyright © 2026 Scott Draper. Loveless software is licensed under the GNU Affero
            General Public License version 3. You may share and change it under that license. The
            software comes without warranty.{' '}
            <a href="https://www.gnu.org/licenses/agpl-3.0.html">Read the license</a>.{' '}
            <a href="/source.tar.gz">Source code</a>.
          </p>
        </footer>
        <Scripts />
      </body>
    </html>
  )
}

function NotFound() {
  return (
    <main>
      <h1>Page not found</h1>
      <p>The page you requested does not exist.</p>
      <Link to="/">Go to the projects directory</Link>
    </main>
  )
}
