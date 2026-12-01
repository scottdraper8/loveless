// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { createFileRoute, Link } from '@tanstack/react-router'
import { Route as LovelessRoute } from './loveless'

export const Route = createFileRoute('/loveless/methodology')({
  component: Methodology,
  head: () => ({ meta: [{ title: 'Loveless methodology' }] }),
})

function Methodology() {
  const dataset = LovelessRoute.useLoaderData()

  return (
    <main>
      <h1>Methodology and limitations</h1>
      <h2>Current availability</h2>
      {dataset.status === 'published' ? (
        <p>
          An authorized release is available for{' '}
          {dataset.yearRange.join('–') || 'an unspecified year range'}. Its chart source is{' '}
          {dataset.source}. The release limitations are listed below.
        </p>
      ) : (
        <p>
          No authorized dataset is currently published. Charts and song details are unavailable.
          This does not establish whether lyrics exist for any chart record.
        </p>
      )}

      <h2>Chart views and denominators</h2>
      <p>
        The year-end view counts a song once per year, using its best-ranked year-end chart entry.
        The weekly view counts every chart appearance, so a longer chart run contributes more
        observations. These views answer different questions and should not be compared as if they
        counted the same things.
      </p>

      <h2>Theme evidence</h2>
      <p>
        If a future authorized release contains analysis, the current baseline looks for selected
        word patterns and produces theme scores. Those scores are exploratory signals, not
        human-validated meanings or calibrated probabilities. Records without enough usable evidence
        are marked as abstained. An unclassified record does not tell us whether lyrics exist; it
        tells us only that the release did not classify that record.
      </p>

      <h2>Coverage and uncertainty</h2>
      <p>
        Theme shares use classified observations as their denominator. Abstained observations are
        excluded. A coverage view compares classified observations with all chart records in the
        selected view. Source coverage, incomplete charts, song matching, ambiguous language, and
        abstentions can affect what is counted. Results describe only the records in a release; they
        do not explain causes or represent every song people heard.
      </p>

      {dataset.status === 'published' ? (
        <>
          <h2>Current release</h2>
          <ul>
            {dataset.limitations.map((limitation) => (
              <li key={limitation}>{limitation}</li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <h2>Rights and release status</h2>
          <p>
            Chart data and any lyric-based analysis remain withheld until the source and intended
            public use have been reviewed. The software license does not grant those data rights.
            Full lyrics are not published.
          </p>
        </>
      )}
      <p>
        <Link to="/loveless">Back to Loveless</Link>
      </p>
    </main>
  )
}
