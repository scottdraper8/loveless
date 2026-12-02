# Loveless production deployment pipeline adversarial audit

**Mode:** Autonomous, review-first. **Base:** public `main` commit `4fd15bb3c21d21e4f7e031a9374488841e13f17d` in an isolated worktree. **Decision under review:** Luna's U08 recommendation to use one TanStack Start app and one production Worker, with `/` for the projects directory and `/loveless` for Loveless, recorded in `.agent-docs/tmp/big-build/loveless-release/work-order.md` and `u08-plan.md` (SHA-256 `15ac790cda1001c462c23177855f68db6ae039e50868e15e0a3a4d87cc13205d` and `caa1ae09b9438e2da37d7a0433932cc2be91a77906d3733c3bd84d878d2412aa`). Plan revision 2 adds audit-backed deployment guidance, removes obsolete local environment examples, and makes the existing direct-route smoke check a required CI gate.

## Scope and requirements

Audit the complete path from source commit and GitHub controls through production build, Wrangler upload, Worker routes, custom hostname/path contract, private R2 data access, and the separate data-publication workflow. Preserve these binding brief requirements:

- **REQ-URL:** `/` is the projects directory; `/loveless` and all Loveless child routes work on the same hostname, including direct navigation, trailing slash, refresh, server functions, assets, and R2-backed paths.
- **REQ-ARCH:** Test whether one TanStack Start application and one Worker is the simplest correct architecture; compare only evidence-backed alternatives.
- **REQ-DEPLOY / REQ-PROD:** Audit manual production-only deployment, CI gates, worker naming/config, branch/environment constraints, secret exposure, and absence of staging choices.
- **REQ-R2:** Audit private binding, data endpoint behavior, publisher rights/validation gates, serialization, promotion, and rollback. Do not inspect confidential rights evidence or publish data.
- **REQ-SECURITY / REQ-HARDEN / REQ-PRECOMMIT / REQ-NOBYPASS:** Audit token scope evidence, GitHub permissions, Harden-Runner pins/egress, independent CI checks, and hook enforcement.

## Work unit

### A01 — End-to-end production pipeline and URL audit

- **Acceptance:** Trace PR-to-production and rights-to-R2 paths; verify the requested `https://projects.scottdraper.io/<projectname>` contract, specifically `/loveless`; determine whether Luna's single-app/single-Worker recommendation is correct and identify any evidence-backed deployment workaround; record severity-ranked findings with file/line or workflow-run evidence, what is verified, what remains unverified, and exact user-owned Cloudflare steps.
- **Scope:** Inspect the current public `main`, run local build/runtime smoke checks that do not contact or mutate Cloudflare, inspect GitHub workflow/settings metadata and sanitized prior workflow logs, and apply narrow fixes to deployment guidance, obsolete environment examples, and the CI route-check gate.
- **Non-scope:** Cloudflare/DNS/token/GitHub-secret changes; production deploys; data fetch, upload, promotion, publication, or rights-record inspection; changes to the user's dirty `/var/home/scott/Repos/loveless` worktree; staging infrastructure.
- **Verification:** Review route/build/workflow/publisher source; run pre-commit, lint, typecheck, application and CI-policy tests, route checks, pipeline validation, dependency audit, production build, and local production Worker HTTP smoke tests; inspect public DNS and GitHub branch/environment/workflow metadata without reading secret values; confirm no production deployment or data publication was triggered during this audit.
- **Risk/estimate:** High; one coordinator turn plus bounded verification.

## Audit method

Treat production success as unproven until the exact path, deep links, emitted asset/server-function URLs, Worker binding, permissions, and workflow order are supported by direct evidence. Distinguish static route declarations from runtime smoke evidence. Do not recommend broad R2 object-read access to make Wrangler pass without first evaluating a narrower route. Do not infer custom-domain/DNS status from repository configuration.
