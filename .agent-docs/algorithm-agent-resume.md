# Agent resume: correctness-first theme-analysis algorithm

## Mission

Continue `song-analysis` toward a defensible, lyric-centered analysis of
relationship themes in popular music. The next agent's primary task is to
design and implement a much better analysis algorithm, but it must not pretend
that chart metadata alone contains lyric evidence.

The user explicitly wants the work built autonomously as far as possible before
deployment, with local development and local data serving working first. Do not
deploy to Cloudflare or create another temporary Cloudflare account unless the
user explicitly changes that instruction.

## Current truth in one paragraph

The chart-ingestion path is now real and local: the community Billboard Hot 100
repository is downloaded and validated, and localhost serves a generated
Parquet dataset covering 1958 onward. The analysis path is not real yet for
that dataset because the source provides chart metadata but no lyrics or
genres, and no authorized lyric corpus/provider exists on this machine. Every
full-history row is therefore an explicit `abstained` classification. The
application correctly refuses to render a fake `All else = 100%` prevalence
series and instead says theme prevalence is unavailable. The next agent must
obtain or connect authorized evidence before claiming meaningful theme results.

## User expectations and non-negotiable correctness rules

- Correctness matters more than quickly making the chart look populated.
- Do not infer lyric themes from song titles, artist names, chart rank, or genre.
- Do not turn missing lyrics into `other`.
- Do not silently drop rows with unavailable evidence.
- Preserve explicit abstention, evidence coverage, provenance, model/version
  metadata, and missingness in generated data.
- Do not publish raw lyrics or raw HTML snapshots.
- Do not scrape Billboard pages as the normal acquisition path.
- Do not add credentials to the repository, generated assets, logs, or commits.
- Do not deploy. The earlier temporary Worker was deleted and its temporary
  Wrangler credential cache was removed.

Before changing architecture, read all of:

- `.agent-docs/proposed-architecture-and-plan.md`
- `.agent-docs/deployment.md`
- this file

The architecture document is the design authority for estimands, source
boundaries, missingness, and publication gates. Some status prose in older
sections may lag the current implementation; verify the code and README too.

## Repository and environment

- Workspace: `/var/home/scott/Repos/song-analysis`
- Shell: zsh
- Node: 26.x available; package requires Node >=20
- Package manager: pnpm 10.30.0
- This directory does not contain a `.git` repository. Do not initialize one.
- Generated data and local DuckDB assets are ignored by `.gitignore`.
- The current local Vite server was left running at:
  `http://127.0.0.1:5173/`
  Check the port before starting another server.

## Current data source and ingestion

The source adapter is in `pipeline/src/sources.ts`.

Default source base URL:

```text
https://raw.githubusercontent.com/mhollingshead/billboard-hot-100/main
```

Relevant source files:

- `valid_dates.json`: ordered list of valid chart dates
- `recent.json`: current/recent chart object used by the health gate
- `all.json`: ingestion-only historical chart array; never fetch this in the
  browser
- `date/<YYYY-MM-DD>.json`: individual chart files, useful for debugging or
  sampling

Current source behavior:

- `CommunityJsonSource.checkHealth()` validates `valid_dates.json` and
  `recent.json`, exact 100-row recent charts, unique ranks 1–100, dates, retry
  behavior, ETag/304 handling, hashes, and freshness.
- A chart date up to seven days ahead of the local clock is accepted because
  Billboard's weekly chart date can lead the retrieval date. This is exposed
  as `freshness.maxFutureDays`.
- `CommunityJsonSource.fetchHistory(throughDate)` downloads and validates the
  full `all.json` archive, excludes charts after the explicit cutoff, converts
  weekly appearances, and derives one year-end chart per year from the last
  selected weekly chart in that year.
- The historical archive currently has 3,551 listed charts. The local run used
  `BILLBOARD_INGEST_THROUGH_DATE=2026-08-19`, selected 3,550 weekly charts, and
  excluded one future-dated source chart.
- Thirteen historical charts have 99 records rather than 100, all missing rank
  100 and with no duplicate/out-of-range ranks. They are retained without
  synthetic padding and listed in manifest limitations.

Run the full local ingestion with:

```sh
BILLBOARD_INGEST_THROUGH_DATE=2026-08-19 pnpm pipeline:ingest
pnpm pipeline:validate
```

The ingestion command is in `pipeline/src/cli.ts` (`ingest-community`). It
currently passes `async () => null` as the lyric lookup. That is intentional
scaffolding and is the main missing piece.

Generated current local assets:

- `public/data/song_analysis.parquet`: approximately 2.9 MB, 361,886 rows
- `public/data/manifest.json`: status `published`, year range 1958–2026
- `public/data/summary.json`: weekly summary row count 354,987; annual summary
  row count 6,898 after annual song-level deduplication
- All generated data is local/ignored and should not be committed.

## Current analysis algorithm: what it actually does

The current classifier is in `pipeline/src/domain.ts`, function
`classifyLyrics`.

It is a deterministic lexical baseline:

1. It searches lyric text with hand-written regular expressions for four
   themes: attraction, dysfunction, commitment, and lust.
2. Each matching pattern adds a hand-tuned weight.
3. If any signal exists, `other` receives a small residual prior (`0.15`), the
   five values are normalized to sum to one, and the top-two margin contributes
   to a confidence score capped at `0.95`.
4. If no signal exists, it returns `other = 1`, confidence `0.25`, and usually
   status `abstained`.
5. `flattenAnalysis` stores scores, confidence, classifier version,
   feature method, status, and provenance.

`pipeline/src/analysis.ts` joins an appearance to a lyric lookup. A missing
document is preserved as an abstention with provenance such as
`missing-lyrics:billboard-community`.

This baseline is acceptable only as a test fixture and regression oracle. It is
not semantically reliable, not calibrated on human labels, and cannot produce
meaningful results for the full chart archive without lyric evidence.

## Current aggregation and UI behavior

Estimands are in `pipeline/src/statistics.ts`:

- `exposureWeighted`: weekly chart appearances, one observation per appearance
- `songWeighted`: year-end rows deduplicated to one canonical song per year

Abstentions are now excluded from theme prevalence denominators. They remain in
row counts and abstention counts. This behavior is tested in
`pipeline/src/statistics.test.ts` and `src/lib/duckdb-query.test.ts`.

The browser SQL is in `src/lib/duckdb-query.ts`. Aggregate queries exclude
`classificationStatus = 'abstained'`; summary and row queries retain those
rows so coverage remains visible.

The dashboard is in `src/routes/index.tsx` and `src/components/ThemeChart.tsx`.
When there is no classified evidence, it renders an explicit unavailable state
instead of an empty-looking theme chart. `All else` should remain a valid
residual class only when there is actual classified evidence; it must not be a
missing-data bucket.

## Evidence/source blocker

A read-only search of `/var/home/scott/Repos` found no lyric corpus, lyric
provider configuration, or derived analysis dataset. The community chart
repository has song/artist/rank/weeks fields only.

A real algorithm therefore requires one of these before meaningful full-history
theme analysis can be built:

1. An authorized local lyric corpus path, with permission to process it for
   derived scores.
2. An authorized lyric API/provider and credentials supplied through local
   environment variables, never committed.
3. An approved analysis endpoint that returns derived theme evidence without
   requiring this project to store raw lyrics.

Do not choose a provider or assume redistribution rights silently. If the user
has not supplied one, stop at the evidence boundary and ask for the source
choice rather than inventing a model result.

## Recommended correctness-first algorithm work

Once evidence is available, implement this in stages.

### 1. Define the target and label semantics

Use multi-label outputs rather than forcing one theme per song. A song can
contain attraction, commitment, lust, and dysfunction simultaneously.

Define:

- theme presence or calibrated intensity for each theme;
- `other` as a residual category only after the five target themes were
  evaluated;
- `abstained`/`insufficient-evidence` as distinct from `other`;
- evidence spans or feature references that justify each positive label;
- explicit handling for metaphor, negation, narrator ambiguity, profanity,
  narrative characters, remixes, instrumental tracks, and duplicate versions.

Do not use confidence as a synonym for evidence availability.

### 2. Build a gold evaluation set

Create a labeled set sampled across decades, chart rank, artist, genre when
available, and song identity. Split by canonical song/artist so the same song
or near-duplicate cannot leak between train and test. Use at least two human
annotators for a meaningful subset, adjudicate disagreements, and record label
guidelines and inter-annotator agreement.

The repository can contain synthetic/non-copyrighted fixtures for pipeline
tests, but real evaluation evidence must follow the selected source's rights.

### 3. Establish baselines before selecting a model

Compare, on the held-out set:

- current lexical baseline;
- a transparent TF-IDF/logistic or linear multi-label baseline;
- an embedding or transformer multi-label classifier if an approved local
  runtime/model is available;
- an approved external analysis provider only if its outputs and terms are
  acceptable.

Report macro/micro precision, recall, F1, per-theme metrics, calibration,
abstention coverage, and per-decade/per-genre breakdowns. Select thresholds on
validation data only. Keep a completely untouched test split.

### 4. Make the pipeline evidence-aware

Extend the analysis schema with enough metadata to distinguish:

- evidence source/provider;
- evidence hash and retrieval timestamp;
- model/classifier version;
- feature method;
- label scores;
- evidence coverage/quality;
- abstention reason;
- optional short evidence references, never raw lyric text in public assets.

Cache source responses privately and deterministically where permitted. Make
retries, rate limits, and failed lookups explicit. A partial lyric refresh must
preserve the last validated release or produce a clearly quarantined release;
it must not silently change denominators.

### 5. Add release gates

Before a theme dataset is considered publishable, require:

- non-zero evidence coverage;
- no unexplained all-abstained release;
- model version and evidence source recorded in the manifest;
- validation metrics above documented thresholds;
- regression tests on the gold set;
- no raw lyrics in public output;
- aggregate denominators that exclude abstentions and are visible in the UI;
- uncertainty/missingness notes for each published view.

If these gates fail, publish chart metadata only and show theme analysis as
unavailable.

## Commands and verification

Fast checks:

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm pipeline:source-dry-run
pnpm pipeline:validate
```

Full local data path:

```sh
BILLBOARD_INGEST_THROUGH_DATE=2026-08-19 pnpm pipeline:ingest
pnpm pipeline:validate
pnpm dev --host 127.0.0.1
```

The local development script preserves an existing generated dataset and
prepares same-origin DuckDB assets under `public/vendor/duckdb/`.

Cloudflare packaging:

```sh
pnpm build
pnpm wrangler deploy --dry-run --env staging
```

The small DuckDB worker script is packaged as a same-origin asset. The
DuckDB-WASM binary is approximately 40.6 MB and exceeds Cloudflare Workers'
25 MiB individual static asset limit, so production still uses the pinned CDN
for that one binary until the planned R2 asset path is configured. Never run an
authenticated deploy in this handoff phase.

## Prior operational incident

An earlier agent mistakenly ran `wrangler deploy --temporary`, creating a
temporary Cloudflare account and Worker. The Worker was deleted explicitly via
the Cloudflare API, the public URL returned 404, and the temporary Wrangler
account cache file was removed. Do not repeat this.

## Definition of done for the next agent

The algorithm work is not done when a chart has colorful lines. It is done when
the next agent can show, locally and reproducibly:

1. authorized evidence enters through a documented adapter;
2. a labeled evaluation set and model comparison justify the chosen method;
3. classifications include provenance, calibration, and abstention reasons;
4. full-history aggregates have interpretable denominators and uncertainty;
5. the UI distinguishes unavailable evidence from residual `other`;
6. all checks pass and the local server serves the resulting assets; and
7. deployment remains a separate, explicitly authorized action.
