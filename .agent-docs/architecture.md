# Production architecture decision

- **Status:** Build decision; Cloudflare resources are not configured.
- **Scope:** Loveless plus the personal-project directory on `projects.scottdraper.io`.

## One app and one Worker

The default is one repository, one TanStack Start application, and one production Cloudflare Worker. A separate `portfolio` repository or front-door Worker is unnecessary unless implementation testing shows a concrete limitation.

TanStack Start owns these page routes:

- `/` — the personal-project directory.
- `/loveless` — the dashboard entry page.
- `/loveless/...` — Loveless methodology and other dashboard routes.

The root shell has one owner. Loveless routes must not claim or shadow `/`. The Worker handles SSR/server functions and serves the built app assets. Unknown routes return a deliberate not-found response. Route tests must exercise direct requests and browser refreshes, not only client-side navigation.

TanStack Start's server functions use the application-wide `/_serverFn/<id>` RPC path. This is a reserved framework transport shared by projects in the app, not a Loveless page or data URL; project pages stay under their named prefix, and analytical data stays under `/loveless/data/`. Built client assets also share the app's `/assets/` path.

All application-owned analytical data URLs stay under `/loveless/` so they do not collide with the directory or future projects. The production data handler will read only allowlisted, immutable object keys through a private R2 binding. Its HTTP contract is: `206 Partial Content` with correct `Content-Range`, `Content-Length`, and `Accept-Ranges: bytes` for a satisfiable range; `416 Range Not Satisfiable` for an invalid or unsatisfiable range; a bodyless `HEAD` with the representation headers a `GET` would return; and `304 Not Modified` for a valid conditional request. An un-ranged `GET` may return `200`, but the browser must never silently fall back to downloading the entire file after range failure. The bucket is never exposed with public access or browser credentials. The DuckDB-WASM binary remains on its explicitly version-pinned CDN unless a future measured need justifies self-hosting it.

## Publishing without a rights gate

The repository owner asserts the rights needed for the data this project acquires, analyzes, and publishes. There is no machine-readable rights record, permission file, or authorization step, and none may be added back as a precondition for acquisition, analysis, publication, or deployment. Confidential agreements are neither needed nor recorded.

What still gates a release is whether the data is sound: the candidate must pass source contracts, freshness checks, quality invariants, schema and count checks, checksums, and the no-abstained-only rule before promotion. A failed validation leaves the currently published manifest unchanged. Full lyrics and credentials are never pipeline outputs. If no analytical dataset exists, the dashboard must say that evidence is unavailable instead of presenting fabricated or fixture-derived findings.

## Data release and rollback

Each permitted data release uses immutable, content/version-specific object keys. The publisher validates every object and its manifest before promoting a single active-manifest pointer. Refreshes are serialized to avoid competing promotions. The prior manifest and its referenced objects remain available until a later, explicit retention action; a failed or interrupted release must leave a recoverable known-good state. Browser range failures produce an explicit error—never a silent whole-file download.

Local unit tests with a mock R2 binding establish this code's range and promotion behavior only. They do not prove Cloudflare's production routing, cache, or binding behavior; those still require the user's eventual production smoke test.

## Legacy inventory and disposition

A read-only comparison found that 77 accessible same-path files were identical between `/var/home/scott/Repos/song-analysis` and Loveless; the meaningful shared pipeline and tests are already present in Loveless. No source-code transplant is needed. Retain and behaviorally review these project-owned contracts:

| Existing module/tests | Disposition |
| --- | --- |
| `pipeline/src/sources.ts`, `pipeline/src/sources.test.ts`, `pipeline/src/schema.ts` | Retain the narrow source contract, freshness/shape validation, response metadata, retries, and fail-closed behavior only where terms permit access. |
| `pipeline/src/normalize.ts`, `pipeline/src/normalize.test.ts` | Retain canonicalization and duplicate/conflict detection when tests demonstrate the intended identity behavior. |
| `pipeline/src/analysis.ts`, `pipeline/src/domain.ts`, `pipeline/src/analysis.test.ts`, `pipeline/src/domain.test.ts` | Retain evidence-aware joins and explicit abstentions; missing lyrics must not be dropped or relabeled as a theme. Labels are independent judgments from a versioned rubric, never word counts or shares that sum to one. |
| `pipeline/src/lyrics.ts`, `pipeline/src/rubric.ts`, `pipeline/src/classifier.ts`, `pipeline/src/judgments.ts`, `pipeline/src/sample.ts`, `pipeline/src/evaluate.ts` | Evidence acquisition verifies title and artist matches, never stores lyric text in Git, and records unjudged outcomes instead of guessing. Committed judgments carry labels and provenance hashes only, so CI can rebuild the release without network lyric access. |
| `pipeline/src/quality.ts`, `pipeline/src/quality.test.ts` | Retain real quality invariants and discriminating failure fixtures. |
| `pipeline/src/publish.ts`, `pipeline/src/publish.test.ts`, `pipeline/src/schema.test.ts` | Rework as needed for versioned releases; preserve schema, counts, manifest/checksum validation and safe failure behavior. |
| `pipeline/src/statistics.ts`, `pipeline/src/statistics.test.ts`, `pipeline/src/statistics-bootstrap.test.ts` | Retain and verify separate annual song-level and weekly exposure estimands, their denominators, and justified bootstrap behavior. |
| `pipeline/fixtures/community/**` | Retain representative valid, stale, malformed, incomplete and duplicate-rank cases; remove fixtures that do not protect a real contract. |
| `src/lib/duckdb-query.ts`, its tests, and DuckDB-WASM integration | Retain only behavior that remains useful for browser-side queries; change paths to the `/loveless` data endpoint and remove whole-file fallback. |

The legacy tree's two unique files are an ignored build-run `.gitignore` and an aborted outdated UI-rebuild log; neither is product source to import. Old decorative UI plans are superseded. Keep deployment configuration production-only. The removed Genius search/scrape/cache path is a starting point for the song-evidence rebuild, not a forbidden area; recover it from history and harden it against the match-quality findings. Reassess every kept test against the build brief instead of retaining it solely because it exists.

The old directory is not a Git worktree and no `scottdraper8/song-analysis` repository was visible to the authenticated GitHub account. The user authorized removal of only `/var/home/scott/Repos/song-analysis` after all useful material is integrated and all required checks pass. Do not touch any remote repository or any other path.

## Cloudflare boundary

Implementation may add Wrangler R2 binding declarations and production-only workflows, but agents must not create Cloudflare resources, edit DNS/nameservers, generate tokens, configure secrets, or deploy. The user performs those steps after receiving an exact handoff checklist.
