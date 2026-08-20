# Song Analysis: Proposed Architecture and Implementation Plan

Status: proposed architecture decision record

Last updated: 2026-08-19

Primary objective: correctness, provenance, reproducibility, and a defensible
analysis. Speed of implementation and minimum effort are secondary.

## Executive decision

Use the public community repository
[`mhollingshead/billboard-hot-100`](https://github.com/mhollingshead/billboard-hot-100)
as the free historical acquisition source, but do not blindly trust it and do
not redesign the entire ingestion system around validation.

The pipeline should have independent source adapters and validation gates:

```text
Community JSON source       primary free acquisition
        |
        v
Schema / freshness / shape validation
        |
        v
Normalization and provenance
        |
        +--> sampled Billboard HTML reconciliation
        |
        v
Native DuckDB ETL and analysis
        |
        v
Immutable Parquet shards + manifests + quality reports
        |
        v
Static GitHub Pages data delivery
        |
        v
TanStack application + lazy DuckDB-WASM exploration
```

Do not use Luminate because the project intentionally needs a no-cost path.
Do not use undocumented Billboard AJAX endpoints as the primary ranking source.
Do not use Quack initially: Quack is a beta DuckDB client/server protocol and
requires a running remote DuckDB server, TLS, authentication, and operational
infrastructure. See the [Quack overview](https://duckdb.org/docs/current/quack/overview)
and [security guidance](https://duckdb.org/docs/current/quack/security).

## Product scope

The product is a transparent, non-technical-facing data explorer/dashboard for
relationship-theme analysis of Billboard Hot 100 history. It should support:

- year-end song-level prevalence;
- weekly chart-exposure analysis;
- rank, date, year, genre, artist, song, and theme exploration as the model
  matures;
- clear denominators, estimands, confidence/abstention counts, and provenance;
- accessible visualizations with equivalent table/data views;
- URL-addressable filters and shareable exploration state;
- source-health and dataset-version visibility.

The analysis must distinguish at least these themes:

1. Falling in love / early attraction / early relationships
2. Breakups / relationship dysfunction
3. Staying in love / long-term commitment
4. Lust
5. Other

The current lexical classifier is only a deterministic baseline. It must remain
versioned and abstention-capable. A semantic model may not replace it without a
human-labeled evaluation set and calibration evidence.

## Current repository state

The repository already contains a TanStack Start application, TanStack Router,
ECharts, a native DuckDB pipeline, browser DuckDB-WASM querying, schema and
quality checks, Parquet publishing, and a small fixture dataset.

Important current limitations:

- `pipeline/src/sources.ts` still expects a narrow fixture-like JSON contract;
- the published Parquet is fixture data only;
- the browser currently initializes DuckDB and queries the dataset on initial
  page load (`src/routes/index.tsx`);
- `src/lib/duckdb.ts` has a whole-file buffer fallback when HTTP range reads
  fail;
- the live community source, Billboard validator, refresh workflow, and real
  dataset partitions are not yet connected;
- full lyrics must not be redistributed; publish derived analysis and evidence
  provenance only.

The current initial-load behavior is acceptable for fixtures but must change
before live data is published. The initial dashboard should not require the
full analytical dataset or DuckDB-WASM startup.

## Source strategy

### Primary free source: community JSON

The community repository provides:

- `recent.json`;
- `valid_dates.json`;
- `date/<YYYY-MM-DD>.json` files;
- `all.json`;
- a documented chart object containing a date and 100 ranked records.

The source is useful but unofficial. It is not automatically authoritative, and
public accessibility does not establish redistribution rights. Record its URL,
commit/ETag where available, retrieval time, content hash, and source version in
the dataset manifest.

Do not make the browser fetch `all.json`. It is an ingestion input only.

### Source-health gate

The scheduled workflow must independently check that the community source is
still functional and current. This is not the same as scraping Billboard for
every refresh.

At minimum, the health check should:

- fetch and validate `valid_dates.json`;
- require a non-empty, strictly increasing date list;
- verify the latest date is within an explicit freshness tolerance;
- fetch `recent.json` and confirm its date matches the latest valid date or
  explain an allowed lag;
- validate exactly 100 records for sampled charts;
- validate ranks are unique and cover 1 through 100;
- reject empty song or artist values;
- validate numeric fields and nullability;
- record response status, ETag, Last-Modified, bytes, and hashes;
- emit a machine-readable health report;
- fail closed and preserve the last known-good published dataset if the check
  fails.

The freshness tolerance must be explicit and tied to the expected Billboard
publication cadence. A stale source should make the workflow visibly unhealthy,
not silently publish stale data as current.

### Billboard reconciliation validator

Billboard.com currently renders the primary rankings in HTML rather than
exposing a stable public ranking JSON endpoint. The validator should sample the
first-party pages, not become the normal acquisition path.

The sample should include:

- the current chart;
- dates near the beginning of the Hot 100;
- representative weeks from each decade;
- recent historical dates;
- a few invalid/non-week dates to test date normalization behavior.

For each sampled page:

- capture the requested and observed chart dates separately;
- validate exactly 100 ranked rows;
- compare rank, title, artist, last rank, peak rank, and weeks on chart where
  both sources expose the field;
- report disagreements with both source values;
- never silently overwrite one source with the other;
- stop or quarantine publication when disagreement exceeds a defined threshold.

An HTML adapter may remain available as a controlled fallback/backfill source,
but it must use conservative request cadence, caching, raw-response hashes,
parser versions, and fail-closed selector/row-count checks. Do not execute
Billboard page JavaScript or advertising scripts in a headless browser unless a
future investigation proves it unavoidable.

## Canonical data model

Keep source-specific records separate from the analytical model.

### Chart appearance fact

One row per chart appearance:

```text
source
source_url
requested_period
observed_period
chart_type
chart_date
year
rank
title
artist
last_rank
peak_rank
weeks_on_chart
source_record_hash
retrieved_at
```

The community JSON source does not provide a guaranteed stable recording ID.
Canonical song identity must therefore be conservative. Do not assume that a
title/artist string always identifies the same recording; preserve raw values,
normalization rules, source provenance, and ambiguity flags.

### Song/entity analysis

Keep lyric-derived fields in a separate song/entity table where possible rather
than repeating them on every weekly appearance:

```text
song_id
canonical_title
canonical_artist
identity_method
identity_confidence
theme_attraction
theme_dysfunction
theme_commitment
theme_lust
theme_other
classification_status
classification_version
feature_method
lyrics_provenance
analysis_retrieved_at
```

### Derived aggregates

Precompute explicitly named estimands:

- annual song-level prevalence: one canonical song counted once per year;
- weekly exposure: chart appearances retained and weighted according to the
  declared exposure rule;
- rank-weighted variants only when clearly labeled;
- denominators, missingness, abstention rates, and confidence summaries;
- source coverage and reconciliation metrics.

Do not present these estimands as interchangeable.

## Data publishing and delivery

Use GitHub Actions to build an immutable dataset release and GitHub Pages to
serve public static assets. GitHub documents a 1 GB published-site limit and a
soft 100 GB/month bandwidth limit; standard GitHub-hosted Actions usage is free
for public repositories. See the [Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)
and [Actions billing](https://docs.github.com/en/actions/concepts/billing-and-usage)
documentation.

Do not publish raw HTML snapshots or raw lyrics as part of the normal public
site. Keep raw evidence in an appropriate retention location only if its rights
and storage policy permit.

Recommended public asset layout:

```text
/data/manifest.json
/data/source-health.json
/data/aggregates/annual-theme.json
/data/aggregates/weekly-exposure.json
/data/song-analysis.parquet
/data/year-end.parquet
/data/weekly/1958.parquet
/data/weekly/1959.parquet
...
```

The exact partition size must be measured. Prefer a small number of coherent
partitions (for example, one file per year or decade) over thousands of tiny
files. Every file must have a content hash, row count, schema version, and
generation metadata in the manifest.

The initial page should fetch only the manifest and precomputed summary assets.
Detailed Parquet shards should be loaded when the user enters a detailed view.

Use same-origin assets where possible. If remote URLs are used, verify CORS,
`HEAD`, `GET`, and HTTP range behavior in CI. DuckDB-WASM supports browser-side
Parquet loading and partial reads, but range requests are not a substitute for
partitioning. See the [DuckDB-WASM deployment guide](https://duckdb.org/docs/current/clients/wasm/deploying_duckdb_wasm),
[data ingestion guide](https://duckdb.org/docs/clients/wasm/data_ingestion), and
[Parquet documentation](https://duckdb.org/docs/stable/data/parquet/overview).

For supply-chain control, self-host the pinned DuckDB-WASM JavaScript, worker,
and WASM artifacts instead of relying on runtime downloads from a third-party
CDN. DuckDB documents static self-hosting as supported.

## Client and framework decisions

### DuckDB

- Native DuckDB: ETL, validation, transformations, and Parquet generation in
  CI/local development.
- DuckDB-WASM: lazy client-side exploration of selected Parquet shards.
- Do not use a monolithic `all.json` file as the browser query source.
- Do not initialize DuckDB-WASM before the initial summary view requires it.

### TanStack

- TanStack Router: retain. Typed, validated URL search parameters are important
  for shareable explorer state, reproducible views, and route-level loading.
- TanStack Start: retain for the current architecture and future server
  boundaries, but do not force analytical rows through server functions. A
  static deployment can use build-time/static manifest data while keeping the
  option of server functions later.
- TanStack Query: currently unnecessary unless real remote server state is
  introduced. Do not keep it merely because the rest of the TanStack stack is
  present.

TanStack Router’s search-parameter and loader model is directly useful here; see
the [search parameter documentation](https://tanstack.com/router/latest/docs/guide/search-params)
and [data-loading documentation](https://tanstack.com/router/latest/docs/guide/data-loading).

### Visualization

Use ECharts for the primary visualizations, with shared theme/config helpers and
accessible table representations. Every chart needs:

- a clear title and unit;
- explicit denominator and estimand language;
- a non-visual table or data view;
- uncertainty/missingness notes where relevant;
- color choices that remain legible in the glassmorphism theme and common color
  vision deficiencies.

## Implementation phases

### Phase 1: source contract and health checks

- Add a source adapter for the community repository’s documented JSON shape.
- Add schema validation for chart objects and date lists.
- Add freshness and source-health reporting.
- Add retry/backoff and conditional requests where appropriate.
- Add fixture files representing valid, stale, malformed, duplicate-rank, and
  incomplete responses.
- Do not make tests depend on the live network.

Acceptance criteria:

- malformed source data fails with actionable diagnostics;
- stale source data cannot publish;
- a source health report is generated on every refresh;
- tests cover actual parsing, normalization, freshness, and failure behavior.

### Phase 2: sampled Billboard reconciliation

- Implement a conservative HTML parser or validator adapter.
- Create a fixed, versioned sample matrix spanning the chart’s history.
- Compare community JSON to Billboard HTML for that matrix.
- Record disagreements and missing fields in a reconciliation report.
- Establish an explicit publication threshold and quarantine policy.

Acceptance criteria:

- requested dates cannot silently become observed dates;
- row counts and rank uniqueness are enforced;
- disagreement output is inspectable and reproducible;
- no browser JavaScript is executed.

### Phase 3: production ETL and analytical model

- Convert source records into chart appearance facts.
- Resolve conservative song identity and ambiguity metadata.
- Keep lyric acquisition/analysis separate from chart ingestion.
- Generate song/entity analysis records with versioned classifier metadata.
- Compute annual song-level and weekly exposure estimands.
- Run quality checks before publishing.
- Generate Parquet with compression and deterministic ordering.
- Generate manifest, hashes, row counts, source coverage, and limitations.

Acceptance criteria:

- a failed lyric lookup produces an explicit abstention, not dropped data;
- duplicate/conflicting chart positions fail;
- chart dates, ranks, row counts, and years are internally consistent;
- rerunning the same input and code produces the same dataset bytes or an
  explicitly documented nondeterministic field policy.

### Phase 4: partitioned static publication

- Decide partition strategy using measured file sizes and query patterns.
- Publish summary assets separately from detailed shards.
- Add immutable dataset-version paths or content-addressed filenames.
- Validate manifest hashes after publication.
- Verify same-origin range requests and fallback behavior.
- Keep the previous validated release if publication fails.

Acceptance criteria:

- initial dashboard payload is small;
- no full analytical file is fetched on initial page load;
- selected views fetch only the required shard(s);
- a corrupted or incomplete shard cannot become current.

### Phase 5: client explorer

- Load summary assets without DuckDB-WASM.
- Initialize DuckDB-WASM lazily for detailed exploration.
- Add a shard-aware data catalog instead of a single hard-coded file.
- Keep SQL generation allowlisted and parameterized/escaped.
- Add cancellation and stale-request handling when filters change quickly.
- Add visible dataset version, source-health status, and limitations.
- Preserve accessible tables and screen-reader descriptions for charts.

Acceptance criteria:

- first paint does not wait for WASM or a large data file;
- filters are validated and represented in the URL;
- changing filters cannot display stale results as current;
- detailed views remain usable on a representative mobile device.

### Phase 6: CI/CD and security hardening

- Add scheduled refresh after the source’s expected update cadence.
- Add manual dispatch for controlled backfills.
- Use least-privilege `GITHUB_TOKEN` permissions.
- Pin all actions to full commit SHAs.
- Use StepSecurity hardened runners/workflow practices where available.
- Inspect and follow the sibling `dbinfo` and `host-judge` security patterns.
- Keep dependency versions pinned and upgrade intentionally.
- Run formatting, lint, typecheck, unit tests, integration tests, pipeline
  validation, dependency audit, and publication smoke tests.
- Ensure untrusted pull requests cannot access publication credentials.

The live workflow must promote only a fully validated release. On failure, it
must leave the prior good dataset in service and make the failure visible.

### Phase 7: optional server path

Do not add this phase until client benchmarks show a real need.

Possible future options:

- TanStack Start server functions backed by native DuckDB;
- a read-only query service;
- Quack connecting browser DuckDB to a hosted DuckDB instance;
- Cloudflare Workers/R2 or another server/object-storage platform.

This phase is justified only for arbitrary whole-dataset queries, low-powered
client performance, private data, or server-side caching. It is not required
merely because the historical source is tens of megabytes.

## External gates requiring user action

Do not guess or create these credentials:

- GitHub repository visibility and Pages configuration;
- Pages custom domain, if desired;
- Cloudflare zone, subdomain, Workers, R2, account ID, and scoped token if the
  optional server phase is selected;
- any authorized lyric source or analysis provider;
- any licensing or redistribution decision for chart data and lyric-derived
  outputs.

Cloudflare is not required for the initial static architecture. The application
must not enable live source credentials or production publication until the
source, rights, and failure policy are explicitly approved.

## First task for a new agent

1. Read this document, `README.md`, `docs/deployment.md`, `package.json`, and
   the existing pipeline tests.
2. Inspect sibling `dbinfo` and `host-judge` repositories for applicable CI and
   security conventions without copying unrelated architecture.
3. Implement only the community JSON source contract and source-health checks.
4. Add fixture-backed tests for valid, stale, malformed, incomplete, and
   duplicate-rank inputs.
5. Add a dry-run command that reports source coverage and latest valid date but
   does not publish or modify production assets.
6. Do not bulk-fetch Billboard, enable Cloudflare, add credentials, remove
   DuckDB-WASM, or redesign the application before the source contract and
   measured coverage are complete.

## Non-negotiable invariants

- Never silently publish stale or partial data.
- Never treat HTTP 200 as semantic success.
- Never drop songs solely because lyric evidence is unavailable.
- Never mix annual song-level prevalence with weekly exposure without labeling
  the estimand.
- Never claim heuristic confidence is a calibrated probability.
- Never publish raw lyrics without an explicit rights decision.
- Never expose secrets in the repository, client bundle, or public data assets.
- Never execute arbitrary remote JavaScript merely to obtain chart data.
- Never make the browser download the full historical source just to render the
  initial dashboard.
