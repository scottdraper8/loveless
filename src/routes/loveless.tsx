// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { createFileRoute, Link, Outlet } from '@tanstack/react-router'
import { getDatasetManifest } from '~/server/dataset'

export const Route = createFileRoute('/loveless')({
  loader: () => getDatasetManifest(),
  component: LovelessLayout,
})

function LovelessLayout() {
  return (
    <>
      <nav aria-label="Loveless">
        <Link to="/loveless">Loveless</Link>
        {' · '}
        <Link to="/loveless/methodology">Methodology</Link>
      </nav>
      <Outlet />
    </>
  )
}
