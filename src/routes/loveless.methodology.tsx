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
      <h2>Chart views</h2>
      <p>
        The year-end view counts a canonical song once per year, using its highest-ranked chart
        entry. The weekly view counts chart appearances, so a longer chart run contributes more
        observations.
      </p>
      <h2>Theme evidence</h2>
      <p>
        A deterministic lexical baseline produces soft theme scores and a heuristic confidence
        signal. These are not validated semantic labels or calibrated probabilities. Missing or
        unclear lyric evidence is recorded as an abstention rather than assigned a theme.
      </p>
      <h2>Coverage and uncertainty</h2>
      <p>
        Results describe the available chart and lyric evidence only. They do not establish causes
        or represent all songs. Source coverage, incomplete charts, ambiguity, remixes, and
        abstentions affect the observed denominators.
      </p>
      {dataset.status === 'published' ? (
        <>
          <h2>Current release</h2>
          <p>
            Coverage: {dataset.yearRange.join('–') || 'not stated'}. Sources: {dataset.source}.
          </p>
          <ul>
            {dataset.limitations.map((limitation) => (
              <li key={limitation}>{limitation}</li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <h2>Current release</h2>
          <p>No authorized dataset is published. Charts and song details remain unavailable.</p>
        </>
      )}
      <p>
        <Link to="/loveless">Back to Loveless</Link>
      </p>
    </main>
  )
}
