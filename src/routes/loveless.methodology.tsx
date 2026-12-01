import { createFileRoute, Link } from '@tanstack/react-router'
import { Route as LovelessRoute } from './loveless'

export const Route = createFileRoute('/loveless/methodology')({
  component: Methodology,
  head: () => ({ meta: [{ title: 'Loveless methodology' }] }),
})

function Methodology() {
  const manifest = LovelessRoute.useLoaderData()

  return (
    <div className="narrow">
      <div className="page-header">
        <div>
          <h1>Methodology</h1>
          <p>How classifications work and what the numbers mean</p>
        </div>
      </div>
      <div className="prose glass-surface">
        <h2>Data model</h2>
        <p>
          The annual view counts canonical songs once per year. The weekly view preserves chart
          appearances, so a long-running hit can be measured as exposure without changing song-level
          prevalence.
        </p>
        <h2>Theme analysis</h2>
        <p>
          Genre and sentiment are useful context, but neither can reliably distinguish attraction,
          dysfunction, commitment, and lust. The current release uses a versioned deterministic
          lexical baseline. It emits soft theme scores, a heuristic confidence signal, a status that
          can abstain, and provenance for every result.
        </p>
        <h2>Uncertainty</h2>
        <p>
          Aggregates are descriptive and should not be read as causal claims about culture.
          Denominators and abstention counts are exposed with the chart. Classification confidence
          is not a calibrated probability. Missing lyrics, ambiguous language, remixes, and changing
          source coverage are surfaced as data-quality metadata.
        </p>
        <h2>Current status</h2>
        <p>
          This release covers {manifest.yearRange[0]}–{manifest.yearRange.at(-1)}.{' '}
          {manifest.limitations.join(' ')}
        </p>
        <Link className="text-link" to="/loveless">
          Back to Loveless
        </Link>
      </div>
    </div>
  )
}
