// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'

const host = '127.0.0.1'
const port = 4179
const origin = `http://${host}:${port}`
const server = spawn(
  'pnpm',
  ['exec', 'vite', 'dev', '--host', host, '--port', String(port), '--strictPort'],
  { stdio: ['ignore', 'pipe', 'pipe'] },
)
let serverOutput = ''
server.stdout.setEncoding('utf8').on('data', (chunk: string) => (serverOutput += chunk))
server.stderr.setEncoding('utf8').on('data', (chunk: string) => (serverOutput += chunk))

async function request(path: string) {
  const response = await fetch(new URL(path, origin))
  return { response, html: await response.text() }
}

try {
  let ready = false
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (server.exitCode !== null) throw new Error(`Vite exited early.\n${serverOutput}`)
    try {
      const response = await fetch(origin)
      await response.body?.cancel()
      ready = true
      break
    } catch {
      await delay(250)
    }
  }
  if (!ready) throw new Error(`Vite did not start.\n${serverOutput}`)

  const directory = await request('/')
  assert(directory.response.status === 200, `GET / returned ${directory.response.status}`)
  assert(directory.html.includes('<h1>Projects directory</h1>'), 'GET / did not SSR the directory')
  assert(directory.html.includes('href="/loveless"'), 'Directory link to /loveless is missing')
  assert(
    directory.html.includes('href="/source.tar.gz"'),
    'Footer link to /source.tar.gz is missing',
  )

  const dashboard = await request('/loveless')
  assert(dashboard.response.status === 200, `GET /loveless returned ${dashboard.response.status}`)
  assert(
    dashboard.html.includes('<h1>Loveless</h1>') &&
      dashboard.html.includes('No authorized dataset is currently published'),
    'GET /loveless did not SSR the honest rights-closed state',
  )
  assert(
    !dashboard.html.includes('song_analysis.parquet') && !dashboard.html.includes('.wasm'),
    'The rights-closed initial response references detailed data or WASM assets',
  )

  const methodology = await request('/loveless/methodology')
  assert(
    methodology.response.status === 200,
    `GET /loveless/methodology returned ${methodology.response.status}`,
  )
  assert(
    methodology.html.includes('<h1>Methodology and limitations</h1>'),
    'Methodology deep link did not SSR the methodology page',
  )
  assert(
    methodology.html.includes('href="/loveless"'),
    'Methodology link does not return to Loveless',
  )

  const trailingSlash = await request('/loveless/')
  assert(
    trailingSlash.response.status === 200,
    `GET /loveless/ returned ${trailingSlash.response.status}`,
  )
  assert(
    trailingSlash.html.includes('<h1>Loveless</h1>'),
    'Trailing slash did not resolve to the dashboard',
  )

  const missing = await request('/this-route-does-not-exist')
  assert(
    missing.response.status === 404,
    `Unknown route returned ${missing.response.status}, expected 404`,
  )
  assert(
    missing.html.includes('<h1>Page not found</h1>'),
    'Unknown route did not render the not-found page',
  )
  assert(missing.html.includes('href="/"'), 'Not-found page has no link to the directory')

  process.stdout.write(
    'SSR route checks passed for /, /loveless, /loveless/methodology, /loveless/, and unknown paths.\n',
  )
} finally {
  server.kill('SIGTERM')
}

function assert(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(message)
}
