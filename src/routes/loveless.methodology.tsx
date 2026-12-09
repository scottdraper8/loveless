// Copyright (C) 2026 Scott Draper
// SPDX-License-Identifier: AGPL-3.0-only

import { createFileRoute, Link } from '@tanstack/react-router'
import { THEMES, themeLabels } from '~/lib/data'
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
          A release is available for {dataset.yearRange.join('–') || 'an unspecified year range'}. Its
          chart source is {dataset.source}; judgments use rubric {dataset.rubricVersion} and model{' '}
          {dataset.judgmentModel}. Release limitations are listed at the end of this page.
        </p>
      ) : (
        <p>
          No validated dataset is currently published. The dashboard shows nothing rather than
          unverified numbers. This does not establish whether lyrics exist for any chart record.
        </p>
      )}

      <h2>Chart bases and denominators</h2>
      <p>
        The weekly basis counts every chart appearance, so a longer chart run contributes more
        observations. The annual basis counts a song once per year, using each year's final weekly
        chart. The chart source does not publish Billboard's official year-end ranking, so the annual
        basis is a snapshot of the year's last chart and is never described as an official year-end
        chart. The two bases answer different questions and should not be compared as if they counted
        the same thing.
      </p>

      <h2>How a song is judged</h2>
      <p>
        Each distinct song is matched to lyric text from a public lyric source. The matcher accepts a
        result only when the normalised title and artist agree; anything else is recorded as an
        ambiguous match and left unjudged. Instrumental tracks, missing text and provider errors are
        recorded separately so coverage stays visible.
      </p>
      <p>
        A fixed rubric of short, closed questions is then applied to the text by a decision model.
        The model answers each question independently, and the labels are assembled in code, so a song
        can carry several themes at once. The themes are: {THEMES.map((t) => themeLabels[t]).join(', ')}.
      </p>
      <p>
        Only matched, non-instrumental songs with a usable answer are labelled <em>judged</em>. Every
        judged song is stored with the rubric version, the model name, its evidence source, its match
        quality and the weakest probability among its positive answers. Model answers are
        per-question estimates and are not calibrated probabilities of the song carrying a theme.
      </p>

      <h2>Coverage and uncertainty</h2>
      <p>
        Theme shares use judged observations as their denominator; unjudged records are counted in
        the coverage view and excluded from shares. Sampling, lyric availability, match quality,
        ambiguous language and abstentions can all affect what is counted. A percentage near a small
        denominator is weak evidence, so every table shows the judged count beside the share.
        Results describe only the released records; they do not explain causes and do not represent
        every song people heard.
      </p>

      {dataset.status === 'published' ? (
        <>
          <h2>Current release limitations</h2>
          <ul>
            {dataset.limitations.map((limitation) => (
              <li key={limitation}>{limitation}</li>
            ))}
          </ul>
        </>
      ) : null}
      <p>
        <Link to="/loveless">Back to Loveless</Link>
      </p>
    </main>
  )
}
