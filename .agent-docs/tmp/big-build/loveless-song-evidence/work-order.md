# Big-build work order: Loveless song evidence

**Authority:** the user's request of 2026-12-09 (audit the whole codebase, do not
gut the product, build and validate the analysis, continue until release ready)
and the source brief `.agent-docs/loveless-build-brief.md`, especially
`REQ-SONG-EVIDENCE`. The user has removed the rights-documentation gate and
affirmed the rights needed for acquired data, so no authorization record may
block acquisition, analysis, publication, or deployment.

**Mode:** autonomous. **Base:** the seed commit recorded in the manifest.

**Target:** the existing production architecture stays: one TanStack Start app,
one Worker, private R2, DuckDB-WASM in the browser. The work replaces the
abandoned lexical classifier and the exclusive-theme schema with measured,
multi-label song judgments, restores lyric acquisition, and produces a
validated release.

## Product requirements for this run

- `REQ-SONG-EVIDENCE`: the first public dataset must carry song-level evidence
  and a defensible judgment method. All-abstained chart history is not a release.
- `REQ-DATA-UX`: evidence, coverage, uncertainty and limitations must be
  described without implying that a score is a validated label or calibrated
  probability.
- `REQ-TESTS`: tests must protect project-owned behavior and fail for real
  defects; no coverage-only tests.
- `REQ-CLEAN`: superseded code, stale guidance and unvalidated artifacts go.
- `REQ-R2`: private bucket, same-origin ranges, validated immutable releases,
  rollback preserved.
- `REQ-CHARTS`, `REQ-BARE`, `REQ-SCSS`: ECharts with accessible data tables,
  semantic unstyled HTML, SCSS as the only authored styling medium.
- `REQ-DOCS`: plain-English visitor documentation matching the real method.
- `REQ-DEPS`, `REQ-PRECOMMIT`, `REQ-NOBYPASS`, `REQ-DEPLOY`, `REQ-PROD`:
  existing controls stay intact and verification stays unbypassed.

## Work units

### U01 — Integrity and legacy-artifact removal
- **Requirements:** `REQ-CLEAN`, `REQ-R2`, `REQ-TESTS`.
- **Acceptance:** no unvalidated legacy dataset is copied into a build; build
  output contains only generated vendor assets and the source archive; the
  audit report records the defects this run fixes.
- **Scope:** `public/`, build scripts, `.gitignore`, audit record.
- **Non-scope:** schema or classifier changes.
- **Verification:** production build artifact scan; `pnpm routes:check`.

### U02 — Multi-label data model and statistics
- **Requirements:** `REQ-SONG-EVIDENCE`, `REQ-DATA-UX`, `REQ-TESTS`, `REQ-R2`.
- **Acceptance:** independent, multi-label theme judgments with per-label
  probabilities; no enforced sum-to-one; no fabricated `confidence`; the
  annual basis is named for what it is (each year's last weekly chart) and is
  not called an official year-end chart; coverage, judgment status and match
  quality are first-class; summaries publish denominators, classified counts and
  per-theme prevalence; single aggregation implementation.
- **Scope:** `pipeline/src/{schema,domain,statistics,quality,publish}.ts`,
  `src/lib/data.ts`, `src/lib/duckdb-query.ts`, tests, fixtures.
- **Non-scope:** lyrics acquisition, rubric, UI layout.
- **Dependencies:** U01.
- **Verification:** `pnpm test`, `pnpm typecheck`, `pnpm pipeline:validate`.

### U03 — Hardened lyric acquisition
- **Requirements:** `REQ-SONG-EVIDENCE`, `REQ-SECURITY`, `REQ-TESTS`.
- **Acceptance:** resumable LRCLIB+Genius acquisition with cache, retries,
  rate limiting and per-song provenance; recording identity checked by
  normalised title and artist with ambiguity recorded rather than collapsed;
  raw text never written to Git, Parquet, summaries or R2; tests use fixtures
  and a fake transport, never the network.
- **Scope:** `pipeline/src/lyrics.ts` and tests, cache layout, `.gitignore`.
- **Non-scope:** classification, publication.
- **Dependencies:** U01.

### U04 — Rubric and decision-model classifier
- **Requirements:** `REQ-SONG-EVIDENCE`, `REQ-DATA-UX`, `REQ-TESTS`.
- **Acceptance:** versioned rubric of named yes/no and ordered questions; labels
  assembled in code; abstention for instrumental, missing, ambiguous or failed
  evidence; per-song provenance naming rubric version, model and weakest
  decisive probability; tests drive the real adapter with a fake transport and
  prove label assembly, abstention and error handling.
- **Scope:** `pipeline/src/rubric.ts`, `pipeline/src/classifier.ts`, tests,
  `.agent-docs/rubric.md`.
- **Non-scope:** prompt tuning against live data, UI.
- **Dependencies:** U02, U03.

### U05 — End-to-end classification, evaluation and dataset
- **Requirements:** `REQ-SONG-EVIDENCE`, `REQ-DATA-UX`, `REQ-TESTS`, `REQ-R2`.
- **Acceptance:** one command produces a validated release candidate from the
  real chart source plus real judgments; a stratified sample across decades is
  classified and reported with measured agreement against a hand-labelled set;
  the candidate records its sampling and coverage limitations honestly.
- **Scope:** `pipeline/src/cli.ts`, evaluation scripts, dataset candidate.
- **Non-scope:** full-catalog backfill beyond the run's capacity, deployment.
- **Dependencies:** U02, U03, U04.
- **Verification:** `pnpm pipeline:validate`; measured metrics recorded.

### U06 — Dashboard, documentation and release verification
- **Requirements:** `REQ-CHARTS`, `REQ-BARE`, `REQ-SCSS`, `REQ-DATA-UX`,
  `REQ-DOCS`, `REQ-CLEAN`, `REQ-TESTS`, `REQ-NOBYPASS`, `REQ-DEPS`.
- **Acceptance:** multi-label prevalence, coverage and judgment status visible;
  song list and per-song evidence view with shareable URLs; accessible tables
  match every chart; visitor documentation describes the actual method and its
  measured limits; every required check passes on the integration branch.
- **Scope:** `src/routes/**`, `src/components/**`, `src/styles/**`, `README.md`,
  `.agent-docs/**`.
- **Non-scope:** Cloudflare wiring, deployment, publication.
- **Dependencies:** U02, U05.

## Boundary

No Cloudflare resource, DNS, credential, GitHub secret, workflow execution,
publication or deployment happens in this run. Publication remains the user's
action.
