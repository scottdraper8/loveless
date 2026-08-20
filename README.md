# song-analysis

An interactive, lyric-centered exploration of relationship themes across
Billboard chart history.

The project follows the TanStack Start, ECharts, DuckDB, TypeScript, pnpm, and
deployment conventions established in the sibling [`dbinfo`](../dbinfo)
repository. CI hardening, pinned action SHAs, scheduled workflows, and
pipeline-oriented tests follow [`host-judge`](../host-judge).

## Local development

```sh
pnpm install
pnpm pipeline:ingest
pnpm dev
```

`pnpm pipeline:ingest` downloads and validates the complete community chart
history into generated Parquet under `public/data/`; the generated files and
same-origin DuckDB-WASM assets are intentionally ignored and must not be
committed. `pnpm dev` preserves an existing ingested dataset and prepares the
local assets before starting Vite, so localhost does not depend on a
cross-origin worker CDN.

Use `BILLBOARD_INGEST_THROUGH_DATE=YYYY-MM-DD pnpm pipeline:ingest` to pin a
local cutoff. `pnpm pipeline:build` remains available for the small deterministic
fixture used by fast tests and clean CI checkouts.
Production builds also self-host the small DuckDB worker script; the larger
WASM binary remains on the pinned CDN until the R2 asset gate is configured.

Useful checks:

```sh
pnpm typecheck
pnpm test
pnpm pipeline:validate
pnpm pipeline:source-dry-run
pnpm build
```

`pipeline:source-dry-run` validates the community Billboard JSON source and
prints a machine-readable health report without publishing or modifying the
dataset. Set `BILLBOARD_SOURCE_BASE_URL` to point at a compatible test source
and use `BILLBOARD_SOURCE_MAX_AGE_DAYS` to override the freshness tolerance.

The pipeline tests are substantive unit tests for normalization, source
contracts, lyric joins, classification behavior, quality invariants, weighted
estimands, and reproducible bootstrap intervals. The generated manifest records
the dataset content version and Parquet checksum; `pipeline:validate` verifies
both before a release can proceed.

## Deployment

Cloudflare Workers is the primary target because the app uses TanStack Start
server functions. GitHub Pages can host a future static-only export, but it
cannot host the SSR/server-function runtime. Follow
[.agent-docs/deployment.md](.agent-docs/deployment.md) for the gated zone, hostname,
Worker, R2, API-token, and GitHub-environment setup.

## Data status

The full local release ingests the community repository's historical Billboard
chart metadata from 1958 onward. The browser queries weekly appearances and
derived year-end slices from the generated Parquet asset. The source's
historical incomplete charts and any future-dated charts excluded by the local
cutoff are recorded in the manifest limitations.

The chart source does not provide lyrics or genres. Until an authorized lyric
or analysis provider is configured, every song is retained with an explicit
abstention rather than fabricated theme evidence. Full lyrics are never
redistributed.

The community adapter uses a deliberately narrow JSON contract and remains
separate from lyric acquisition. Source terms, access method, cadence, and
lyric redistribution rights must be settled before publishing theme analysis
or adding a lyric-backed refresh stage.
