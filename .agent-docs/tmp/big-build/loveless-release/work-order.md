# Big-build work order: Loveless production release readiness

**Authority:** User build brief at `.agent-docs/loveless-build-brief.md` (all 24 `REQ-*` IDs).
**Mode:** Autonomous.  
**Target:** One TanStack Start application and one production Cloudflare Worker. `/` is the projects directory; `/loveless` and its child routes are the dashboard. No separate `portfolio` repository unless implementation evidence justifies one.  
**External boundary:** Do not create/configure Cloudflare resources, change DNS, create tokens, configure GitHub secrets, deploy, create a remote, or push code. The user performs Cloudflare wiring. No staging environment or deploy option.

## Legacy comparison and preservation

The old local `/var/home/scott/Repos/song-analysis` tree was compared read-only with Loveless. The useful pipeline and behavioral tests are already present in Loveless; do not copy the old tree wholesale. Preserve and critically verify source freshness/contracts, explicit abstentions, distinct weekly-exposure and annual-song estimands, quality checks, checksum/manifest validation, and deterministic fixtures. The old UI/staging/GitHub Pages plans, aborted UI log, and Genius lyrics scraping/cache are not approved defaults. After all admitted work is complete and verified, remove only that exact old local directory (user authorized); never change a remote repository.

## Scope and requirements

The work covers every requirement in the authoritative brief: `REQ-URL`, `REQ-ARCH`, `REQ-R2`, `REQ-DEPLOY`, `REQ-PROD`, `REQ-PORTFOLIO`, `REQ-BARE`, `REQ-SCSS`, `REQ-CHARTS`, `REQ-DATA-UX`, `REQ-LICENSE`, `REQ-DEPS`, `REQ-UNSTALE`, `REQ-PRECOMMIT`, `REQ-NOBYPASS`, `REQ-DEPENDABOT`, `REQ-HARDEN`, `REQ-SECURITY`, `REQ-TESTS`, `REQ-TEST-METHOD`, `REQ-DOCS`, `REQ-CLEAN`, `REQ-LEGACY`, and `REQ-PERSIST`.

Rights are a fail-closed release invariant. No public chart dataset or lyric-derived claim may be generated, uploaded, promoted, or deployed without documented permission for that source and use. With rights absent, local source-health/validation may run only if source terms permit; public publication and deployment remain disabled and the active manifest remains unchanged. Never emit lyrics.

## Work units and DAG

### U01 — Architecture, legacy inventory, and rights contracts
- **Requirements:** `REQ-URL`, `REQ-ARCH`, `REQ-R2`, `REQ-PROD`, `REQ-PORTFOLIO`, `REQ-DATA-UX`, `REQ-PERSIST`, `REQ-LEGACY`.
- **Acceptance:** Explicit single-app route/data contracts; rights-gate states and publication effects; production-only boundary; inventory says which legacy behaviors are useful, already present, obsolete, or blocked by rights.
- **Scope/files:** Architecture and deployment contract docs, `.agent-docs/**`, `AGENTS.md`; no Cloudflare mutation.
- **Non-scope:** Legal determinations or implementation of Cloudflare resources.
- **Dependencies:** none.
- **Verification:** Requirement/route/rights contract review.
- **Risk/estimate:** High; 4–5 Luna turns.

### U02 — CI, dependency, and security groundwork
- **Requirements:** `REQ-DEPS`, `REQ-PRECOMMIT`, `REQ-NOBYPASS`, `REQ-DEPENDABOT`, `REQ-HARDEN`, `REQ-SECURITY`, `REQ-TESTS`, `REQ-PERSIST`.
- **Acceptance:** Exact versions, frozen installs, immutable action pins where supported, Dependabot security PRs without auto-merge, repository-specific pre-commit checks run independently in CI, secrets/hygiene checks, proportionate Harden-Runner policy, no bypasses/suppressions/blanket exclusions.
- **Scope/files:** `.github/**`, `package.json`, lockfile, `.npmrc`, pre-commit/lint/format configuration, `AGENTS.md`.
- **Non-scope:** Credentials or weakened checks.
- **Dependencies:** U01.
- **Verification:** Frozen install, full pre-commit, lint, typecheck, tests, build, pipeline validation, audit, workflow policy checks.
- **Risk/estimate:** High; 5–7 Luna turns.

### U03 — TanStack root shell and projects directory
- **Requirements:** `REQ-URL`, `REQ-PORTFOLIO`, `REQ-BARE`, `REQ-DOCS`, `REQ-CLEAN`.
- **Acceptance:** `/` renders a semantic, accessible, unstyled directory in this repo/app and links to `/loveless`; root shell/route have one owner; unknown paths have deliberate not-found behavior.
- **Scope/files:** Root route, shared shell, directory content/components and route generation.
- **Non-scope:** Dashboard components or decorative styling.
- **Dependencies:** U01, U02.
- **Verification:** Typecheck/build; SSR checks for `/`, navigation and not-found.
- **Risk/estimate:** Moderate; 3–4 Luna turns.

### U04 — Rights-gated pipeline and behavioral acceptance tests
- **Requirements:** `REQ-R2`, `REQ-DATA-UX`, `REQ-TESTS`, `REQ-TEST-METHOD`, `REQ-CLEAN`, `REQ-LEGACY`.
- **Acceptance:** (1) No rights or failed validation means no public artifact/promotion and no manifest mutation. (2) Freshness/source-contract tests reject stale, malformed, incomplete, or invalid inputs. (3) Missing lyrics remain abstentions; no lyrics are emitted. (4) Annual song-weighted and weekly exposure estimands have independently justified denominators and behavior tests. (5) Quality/schema/count/coverage/checksum invariants are enforced. (6) Deterministic fixtures cover valid/stale/malformed/incomplete/duplicate-rank/denied-rights/failure-preservation cases.
- **Scope/files:** `pipeline/**`, data schemas, fixtures, tests and local release tooling; reuse legacy code only after review.
- **Non-scope:** Obtaining rights, lyric providers, scraping, or publishing under unresolved rights.
- **Dependencies:** U01, U02.
- **Verification:** Pipeline tests and validation; fault injection proves invalid inputs/closed rights do not change the active manifest; artifact scan proves lyrics absent.
- **Risk/estimate:** High; 8–11 Luna turns.

### U05 — Private R2 endpoint and serialized publisher
- **Requirements:** `REQ-R2`, `REQ-ARCH`, `REQ-TESTS`, `REQ-SECURITY`.
- **Acceptance:** Private allowlisted R2 reads via same-origin Worker; correct `206` range headers, `416` for invalid/unsatisfiable range, `HEAD` without body and GET-equivalent metadata, validators/`304`; no browser full-file fallback after range failure. Immutable version keys; single-writer serialization; switch manifest only after rights+artifact validation; preserve previous release for rollback.
- **Scope/files:** Worker data handler, R2 binding/types, publisher/promotion tests, deployment contract docs.
- **Non-scope:** Cloudflare resources, secrets, DNS or deployment.
- **Dependencies:** U01, U02, U04.
- **Verification:** Mock-R2 tests for `200/206/304/416`, HEAD, traversal/unknown keys, no-fallback, concurrency exclusion, denied rights, validation failure, interrupted promotion and rollback. State explicitly that mocks do not prove Cloudflare production behavior.
- **Risk/estimate:** Very high; 7–10 Luna turns.

### U06 — Loveless routes and dashboard
- **Requirements:** `REQ-URL`, `REQ-BARE`, `REQ-SCSS`, `REQ-CHARTS`, `REQ-DATA-UX`, `REQ-TESTS`.
- **Acceptance:** `/loveless` and children work on refresh/deep links/server functions/assets; initial view avoids WASM and detailed Parquet; data detail loads by ranges; filter URLs validate; stale responses cannot appear current; ECharts includes labels/legend/tooltips and accessible table/data alternative; rights-closed state is honest. SCSS is the only authored styling medium; decorative styles and whole-file fallback are removed.
- **Scope/files:** Loveless route subtree, dashboard components, data client/query code, SCSS and tests.
- **Non-scope:** Root shell ownership, decorative redesign, lyric acquisition, unauthorized claims.
- **Dependencies:** U01, U02, U03, U04, U05.
- **Verification:** Typecheck/tests/build/browser checks for root-independent Loveless routes, deep-link refresh, invalid filters, closed-rights state, no initial WASM/Parquet request and no full-file retry.
- **Risk/estimate:** High; 8–11 Luna turns.

### U07 — License, user docs, and stale-guidance cleanup
- **Requirements:** `REQ-LICENSE`, `REQ-DATA-UX`, `REQ-TEST-METHOD`, `REQ-DOCS`, `REQ-CLEAN`, `REQ-PERSIST`.
- **Acceptance:** AGPL-3 complete text and SPDX; plain-English visitor guidance accurate to actual routes, rights/evidence/provenance/estimands/uncertainty; stale staging/GitHub Pages/old route instructions removed. Mazarbul content is not copied unless a compatible license is established; its consulted repo had no evident license.
- **Scope/files:** `LICENSE`, justified notices, README/help/methodology, `AGENTS.md`, `.agent-docs/**`.
- **Non-scope:** Relicensing third-party material or granting source rights.
- **Dependencies:** U01, U03, U04, U06.
- **Verification:** SPDX/documentation-link checks and review/search for obsolete or misleading text.
- **Risk/estimate:** High; 4–6 Luna turns.

### U08 — Production-only workflows
- **Requirements:** `REQ-DEPLOY`, `REQ-PROD`, `REQ-R2`, `REQ-SECURITY`, `REQ-URL`, `REQ-CLEAN`.
- **Acceptance:** Local/CI health/validation is non-publishing and only runs when source terms allow. Separate manual production release/deploy path refuses publication without rights approval and U04 validation; serialized promotion preserves active manifest on failure. Exactly one production Worker; no staging config/options; no credentials available to untrusted PRs.
- **Scope/files:** `.github/workflows/**`, `wrangler.jsonc`, deployment docs, README.
- **Non-scope:** Running workflows, configuring secrets, resources, DNS, publication or deployment.
- **Dependencies:** U02, U04, U05, U07.
- **Verification:** Workflow/YAML checks for triggers, separation/order, rights gate, serialization, absence of staging, permissions, action pins; mock-only dry run.
- **Risk/estimate:** Very high; 5–7 Luna turns.

### U10 — Personal Unstale setup and dependency review
- **Requirements:** `REQ-UNSTALE`, `REQ-DEPS`, `REQ-DEPENDABOT`, `REQ-CLEAN`, `REQ-PERSIST`.
- **Acceptance:** Initialize the locally available, exact-reported Unstale CLI using personal mode and no release-note inference. Use an official catalog/service source verified from primary documentation; do not guess URLs or create a local unsigned catalog. Run a useful report/advisory review against the final pinned dependency/tool set and record only concise, non-personal findings. Review any recommendation manually; make no automatic upgrades or PRs. Verify the documented metadata flow before setup, keep personal ledger/context out of Git, and remove unused generated agent-specific hooks/integrations while retaining only artifacts useful to this project.
- **Scope/files:** `.unstale/**`, generated agent skill/integration files, `AGENTS.md`, and concise dependency-review guidance; inspect existing paths before writing.
- **Non-scope:** Shared decision ledger, optional shared-coverage contributions, release-note model providers, code/path/secret disclosure, automatic package changes, or adding an unreviewed project dependency.
- **Dependencies:** U01.
- **Verification:** Check exact CLI version; validate resulting config and Git visibility; run `unstale status`, `unstale advisories`, and the appropriate deterministic digest/review commands with inference disabled against the current pinned dependency set; confirm no generated personal state is tracked. U09 repeats the review against the final integrated dependency set.
- **Risk/estimate:** Moderate; 4 Luna turns.

### U09 — Independent integration/release review and legacy cleanup
- **Requirements:** all 24 requirements, with `REQ-LEGACY` and `REQ-UNSTALE` explicit.
- **Acceptance:** Every requirement is evidenced; required checks pass; high-risk routing/R2/workflow changes independently reviewed; exact six-file overlay and actual diff are checked. Only after completion and successful verification, remove and confirm absent exactly `/var/home/scott/Repos/song-analysis`; do not change any remote repository or any other path.
- **Scope:** Whole-build diff and behavioral review; conditional authorized local cleanup only.
- **Non-scope:** Other cleanup, changing active `main`, Cloudflare/DNS/secrets, deployment, push, remote creation.
- **Dependencies:** U01–U08 and U10.
- **Verification:** Full CI-equivalent checks; route/browser tests; range/promotion negatives; staging-reference search; repeat Unstale status/advisory review against final dependency pins; record verification before exact-path cleanup.
- **Risk/estimate:** Very high; 6–9 Luna turns.

**DAG:** `U01 → {U02, U10}; U02 → {U03, U04}; U04 → U05; {U03, U04, U05} → U06; {U01, U03, U04, U06} → U07; {U02, U04, U05, U07} → U08; {U01…U08, U10} → U09`. U03/U04 may run in parallel after U02; U10 may proceed independently after U01; honor file ownership.

## Resource envelope

Maximum concurrency: 3 Luna agents. Estimated total: 57–78 Luna turns including bounded fixes and independent reviews. Allow up to two focused revision cycles per high-risk unit. Replan only if source rights, a material architectural defect, or actual effort materially expands the authorized scope.

## Build-branch safety

The active `main` is dirty at base commit `0e5943f224c4a817e74b1c9573f2d3c4fd78fa3f`. The exact six overlay paths are `.agent-docs/agent-resume.md`, `.agent-docs/algorithm-agent-resume.md`, `README.md`, `package.json`, `.agent-docs/loveless-build-brief.md`, and `AGENTS.md`. Record their hashes and the current brief hash, create a dedicated integration branch/worktree, apply the exact overlay, and verify its hashes before implementation. Do not reset, overwrite or clean the active `main` worktree.
