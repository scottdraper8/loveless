# Audit: Loveless before the song-evidence build

**Scope:** every tracked source file, the pipeline, the Worker data path, the
dashboard, CI, and the stored local artifacts. **Base commit:** `63152ad`.

## Findings

### P1 — Theme scores are forced to sum to one

`schema.ts` rejects any row whose five theme scores do not total 1, and
`domain.ts` `normalizeScores` divides by the total and injects `other: 0.15`.
A song cannot be both affectionate and conflicted, which is false of most songs
and structurally blocks multi-label analysis. This is the root cause of the
"woefully inaccurate" judgment: the model is not allowed to express the truth.

### P1 — `year-end-top-100` is not a year-end chart

`sources.ts` `buildYearEndAppearances` copies each year's **last weekly chart**
into a second chart type named `year-end-top-100`. The source has no official
Billboard year-end chart. Every dashboard label, methodology sentence, and test
that calls this a year-end chart is wrong. The proposal already requires that a
final weekly chart must not be labelled a year-end chart.

### P1 — `confidence` is a formula, not a measurement

`domain.ts` computes `0.45 + margin * 0.7`, clamped, and publishes it in a column
named `confidence`. Nothing validates it. `statistics.ts` averages it and the
summary exposes `averageConfidence`. Publishing it as confidence is unsupported.

### P2 — Duplicate aggregation logic

`pipeline/src/statistics.ts` (published summary) and `src/lib/data.ts`
`aggregateRows` (browser) compute yearly theme averages independently. They will
diverge as soon as the schema changes; one must go.

### P2 — Unvalidated legacy artifact is deployed

`public/` is gitignored, but `public/data/{manifest,song_analysis.parquet,
summary.json}` from the old tree still exists locally and `vite build` copied it
into `dist/client/data/`. No validation, provenance, or R2 promotion is
involved. It must not be shipped.

### P2 — Dead classification state

`classificationStatus` includes `'semantic-review'`, which no code can produce.
The enum is a leftover of an abandoned path.

### P3 — Unused uncertainty machinery

`bootstrapInterval` exists and is tested but is never used by the publisher, so
published aggregates carry no uncertainty.

### P3 — Song rows imply a single label

`SongRows.tsx` picks a dominant theme and prints one label, reinforcing the
false exclusivity of the current model. Drill-down is limited to `LIMIT 12`
rows with no per-song view.

## What is sound and stays

- Source contract, freshness, retry and ETag handling (`sources.ts`).
- Identity canonicalisation and duplicate/conflict detection (`normalize.ts`).
- R2 range endpoint, allowlist, conditional requests, no whole-file fallback
  (`src/server/r2-data.ts`).
- Immutable release keys, checksum verification, conditional pointer promotion,
  rollback (`publish.ts`, `r2-publisher.ts`).
- Rights gate removal and the SubQ client from the seed commit.
- Bare, semantic UI with ECharts and accessible tables.
- CI, pre-commit, policy tests, Dependabot, Harden-Runner, AGPL licensing.

## Consequence for the build

The data model, not the dashboard, is the blocker. Work therefore starts at the
row schema and the judgment contract, and the UI follows the corrected model.
