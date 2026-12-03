# Loveless and Projects Directory — Build Brief

**Status:** Authoritative product and engineering brief for the pre-release rebuild.  
**Product name:** Loveless.  
**Production URL:** `https://projects.scottdraper.io/loveless`.  
**Projects directory URL:** `https://projects.scottdraper.io/`.

The user considers the current implementation unfinished and open to redesign; see `.agent-docs/loveless-research-proposal.md` for the next proposed build. This brief records the user's goals so they survive context changes. For a substantial change, read it before planning, reference its requirement IDs in the big-build manifest, and do not silently weaken or expand it.

## 1. Product goal

Build a release-ready personal-project directory at `projects.scottdraper.io` and host the Loveless Billboard relationship-theme dashboard at `/loveless`. Default to one TanStack Start application and one production Worker, with `/` owned by the projects directory and `/loveless` plus its child routes owned by Loveless. A separate local `portfolio` repository is optional only if implementation evidence shows it is needed; explain that decision. Cloudflare resources, DNS, credentials, and production deployment are user-operated setup and must not be changed by an agent.

Loveless explores relationship-theme evidence over Billboard Hot 100 history. Preserve the sound core of the existing ETL and DuckDB-WASM approach where it remains sound, use Apache ECharts for charts, and freely replace the current frontend and repository organization where that improves the product. Do not preserve a design or implementation merely because it already exists.

The old local `/var/home/scott/Repos/song-analysis` tree has been compared with Loveless. The useful source pipeline and its behavioral tests are already present in Loveless, so do not copy the old tree wholesale. Preserve and critically review its source-contract/freshness validation, abstention semantics, weekly-versus-annual estimands, quality checks, checksummed publication, and deterministic fixtures. The old staging/GitHub Pages plans, decorative UI plans, and aborted UI-rebuild log are not approved defaults. Recover the Genius lyric-scraping/cache path from Git history for evaluation and redesign. After the build has incorporated any needed material and verification is complete, remove that obsolete local `song-analysis` directory only; do not delete or rename any GitHub repository.

## 2. Binding requirements

### Product, URLs, and deployment

- **REQ-URL:** The projects directory is served at `/`; Loveless is reachable at `/loveless` on the same hostname. Handle trailing-slash, deep-link, refresh, server-function, and asset URLs correctly under the prefix.
- **REQ-ARCH:** Design and implement the simplest production-only Cloudflare architecture. Default to one TanStack Start app and Worker owning the directory at `/` and Loveless at `/loveless`; route assets, server functions, and R2-backed data correctly. Use separate Workers or a path-aware front door only if implementation evidence justifies the extra deployment boundary. Do not assume Squinchmods' hostname dispatch automatically solves subpath mounting.
- **REQ-R2:** Keep published analytical data in a private production R2 bucket, accessed through a same-origin Worker endpoint. Preserve HTTP Range semantics for browser DuckDB reads. Publish versioned data safely: validate rights and artifacts before switching the active manifest, serialize publishers, and leave the last known-good version available for rollback. Without documented publication rights, workflows may perform local source-health checks and non-publishing validation, but must not upload, promote, or deploy a dataset. Do not put full lyrics, credentials, or secrets in R2.
- **REQ-SONG-EVIDENCE:** The first public dataset must support relationship-theme analysis with song-level evidence and a defensible judgment method. Chart history with every song marked as abstained is not an acceptable release. Keep raw song text and confidential material outside the public repository and published R2 objects. Evaluate Genius and LRCLIB acquisition and the user-provided SubQ and local decision models against measured matching and classification quality. The user has affirmed source rights and need not disclose confidential records.
- **REQ-DEPLOY:** Provide production-ready, manually triggered GitHub Actions deployment and data-refresh workflows, CI gates, Wrangler configuration, and clear instructions. Do not create Cloudflare resources, alter DNS/nameservers, create tokens, configure GitHub secrets, or deploy. The user will perform Cloudflare wiring after implementation.
- **REQ-PROD:** There is one production environment. Do not provision or retain a staging Worker, bucket, or deployment choice. Use local tests, CI, and reviewable data releases as safeguards.
- **REQ-PORTFOLIO:** Keep projects-directory content cleanly organized and independently maintainable inside Loveless by default. Only create a separate local `portfolio` repo if the chosen architecture requires it, and do not create a GitHub remote or push code unless separately authorized.

### Frontend and style

- **REQ-BARE:** Remove the current decorative UI styling and rebuild the frontend as bare, semantic, functional HTML with the browser's default presentation. Do not add a replacement design system or decorative CSS. Preserve usable controls and understandable content.
- **REQ-SCSS:** Set up SCSS as the sole authored styling medium. Keep the SCSS entry/build path ready for future styling, but do not use it to recreate the current design. Keep only the minimum non-decorative rules strictly necessary for functionality or accessibility, with each exception documented.
- **REQ-CHARTS:** Continue to use Apache ECharts. Keep charts understandable and operable while the page is otherwise unstyled; rely on clear labels, legends, tooltips, and an accessible data alternative rather than decorative styling.
- **REQ-DATA-UX:** Explain the dataset's evidence, coverage, uncertainty, and limitations clearly. Do not imply that lexical baseline scores are validated semantic labels or calibrated probabilities.

### License, security, dependencies, and workflow

- **REQ-LICENSE:** License the project under GNU AGPL version 3. Use a consistent SPDX identifier and include the complete license text and notices. Do not relicense third-party material; preserve required notices for any authorized reference material copied into the repo.
- **REQ-DEPS:** Pin direct dependencies, development dependencies, package-manager/tool versions, and GitHub Actions to exact versions/immutable commit SHAs where supported. Keep lockfiles authoritative and require frozen installs in CI. Avoid unnecessary dependencies.
- **REQ-UNSTALE:** Initialize and use the available `unstale` CLI to review this repository’s exact-pinned public dependencies and tooling for applicable upstream changes, deprecations, and security advisories. Use personal mode, disable release-note model inference, and do not share decisions or generated review context. Use only an official catalog/service source verified from primary documentation; never guess a custom catalog. Review findings manually—do not auto-upgrade dependencies or create automatic PRs. Before setup, disclose the CLI’s documented metadata flow (public package identities to Unstale and package names/versions to OSV; no code or file paths). Keep only project-relevant generated integration files; do not leave unused agent-specific hooks or tracked personal state.
- **REQ-PRECOMMIT:** Design repository-specific pre-commit hooks for formatting, linting, configuration/document validation, secrets/hygiene, and fast high-value checks. Run them in CI as well as locally. Do not add blanket exclusions, inline suppressions, or lazy no-op hooks to hide failures.
- **REQ-NOBYPASS:** Agent instructions must prohibit bypassing hooks with `--no-verify`, `SKIP`, or equivalent and prohibit inline suppressions as a shortcut. CI must independently run required checks so local hook bypass cannot silently pass. Fix root causes or document a narrowly justified exception in review; never weaken the gates merely to pass.
- **REQ-DEPENDABOT:** Configure Dependabot to open security-fix pull requests (including pinned corrected versions and lockfile updates where applicable) but never auto-merge them. Cover the package ecosystem and GitHub Actions used by the project. Document any settings that can only be enabled in GitHub repository settings.
- **REQ-HARDEN:** Use StepSecurity Harden-Runner in GitHub workflows, pin its action to an immutable SHA, and apply a reasonable egress policy compatible with required source ingestion and deploy operations.
- **REQ-SECURITY:** Use enforceable security controls drawn from relevant sibling projects (including dbinfo, squinchmods, redstone-backport, search-probes, aaru engine, and mazarbul) and current primary guidance. Security gates must be proportionate; do not add unreasonable waiting periods or ceremonial controls. Never commit secrets or lyric text.

### Tests and durable project guidance

- **REQ-TESTS:** Build a deliberate test suite from the system's actual behavioral contracts. Tests must exercise logic controlled by this code, fail for meaningful defects, and use realistic fixtures/integration boundaries. Avoid tests that merely execute lines, assert constants, always pass, duplicate stronger coverage, over-mock collaborators, or test third-party/framework behavior.
- **REQ-TEST-METHOD:** Read the Mazarbul `behavioral_testing_overhaul_agent_protocol.md` and `Evidence_Governed_Agentic_Reverse_Engineering.pdf`. Adapt the applicable methodology to a new codebase; do not perform needless reverse engineering. Copy or distill useful material only with attribution and compatible licensing; keep retained guidance concise and actionable.
- **REQ-DOCS:** Write user-facing README/help/methodology documentation in plain English for non-technical visitors. Focus on how to use the directory and dashboard, what the charts mean, data provenance, uncertainty, and limitations—not contributor onboarding. Keep technical agent/developer policy in `.agent-docs/` or `AGENTS.md`.
- **REQ-CLEAN:** This is pre-release. Remove superseded code, stale instructions, obsolete workflows, unused dependencies, and old-state references as the new design replaces them. Do not leave dead code, compatibility shims, or deprecation scaffolding. Keep no historic changelog of agent work.
- **REQ-LEGACY:** Compare the old local `song-analysis` tree before cleanup; retain any verified useful behavior/tests that are not already present, and remove that local directory only after the build and verification are complete. The old directory is not a Git worktree and no `scottdraper8/song-analysis` GitHub repository was visible to the authenticated account. Do not delete, rename, or modify any remote repository.
- **REQ-PERSIST:** Keep this brief as the durable source of product intent. Root agent instructions must direct future agents to it and to the big-build workflow. Keep only active, useful context; update the brief only when the user changes a goal.

## 3. Testing standard

A test is justified only when it protects an observable behavior or invariant owned by this project. Before adding it, state the defect it would catch and demonstrate that it fails when that behavior is deliberately broken or otherwise show why the assertion is discriminating. Prefer real pipeline transforms, real DuckDB queries over small deterministic Parquet fixtures, source-contract fixtures, Worker/route behavior, and browser-level checks for critical user paths. Mock only true external boundaries (network, Cloudflare bindings, clocks) and keep those adapters narrow. Tests must be deterministic, explain the contract they protect, and run in the normal CI path. Do not add snapshots as a substitute for behavioral assertions.

## 4. Release boundary

“Release ready” means source, documentation, tests, CI, pinned dependencies, Dependabot, Wrangler/R2 design, production-only deployment configuration, and user-action instructions are complete and verified locally/through CI. It does **not** authorize changing Cloudflare DNS, creating or configuring Cloudflare resources, storing credentials, deploying, or publishing. At handoff, list the exact Cloudflare actions the user still needs to perform.
