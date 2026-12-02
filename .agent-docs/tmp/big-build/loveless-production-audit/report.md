# Loveless production pipeline audit

**Audited source:** public `main` at `4fd15bb3c21d21e4f7e031a9374488841e13f17d`.
**Product path:** `https://projects.scottdraper.io/loveless`.
**Architecture decision:** Luna's recommendation remains correct: one TanStack Start app and one production Worker, with `/` for the directory and `/loveless` for Loveless. A second Worker would add routing and deployment boundaries without solving a demonstrated problem. Cloudflare Custom Domains send all paths on the hostname to the Worker; the application router then distinguishes `/` and `/loveless`.

## Findings

### P1 — Worker deployment is blocked by Wrangler's R2-binding preflight

The two latest GitHub deployment attempts, runs `46813511767` and `46813848109`, failed before upload with authentication error `10000` on `GET /accounts/<account-id>/r2/buckets/loveless-data`. The built production config contains the expected `DATA` binding to `loveless-data`. The scoped token shown in the Cloudflare setup is an account-owned token with `Individual Workers Editor` for the existing Worker `loveless`.

The repository pins Wrangler `4.124.0`. Its resource check reuses an R2 binding already present on the remote Worker when the binding name and bucket match; when there is no matching remote binding, it asks the R2 API whether the bucket exists. This matches the failure location. Current Cloudflare Workers guidance says an existing Worker Editor role is sufficient to deploy a Worker with an R2 binding and does not require separate access to the bound bucket. The token screen the user supplied did not offer a metadata-only R2 permission. The deployment instructions now direct the user to pre-add `DATA` → `loveless-data` to the existing Worker in the dashboard, confirm `CLOUDFLARE_ACCOUNT_ID` is the account that owns both resources, then retry. Do not add broad R2 object read/write access to the Worker deployment token. If the retry still fails after those checks, the remaining issue needs Cloudflare-side resolution; do not broaden the token as a guess.

**Not verified:** No token values were read, no Cloudflare settings were changed, and no production deploy was run. The suggested pre-binding path is supported by Wrangler's resource check and Cloudflare's documented role model, but only the user's next deployment can prove the account accepts it.

### P1 — Data publication remains intentionally closed without its private rights input

The public repository has no `pipeline/rights.json`. The production data workflow requires that file before ingestion, candidate creation, or any R2 request; the local validation command passes in rights-closed mode because there are no release artifacts. This is a code-state observation, not a conclusion that the user lacks source rights. The user has said approved evidence exists but is confidential and must not be shared with an AI agent. No evidence was inspected and no dataset was fetched, uploaded, promoted, or published.

Because this repository is public, do not commit a confidential rights record unless its disclosure is authorized. The deployment guide now states that data publishing remains blocked and code can deploy rights-closed. If GitHub-based data publication is wanted later, it needs an explicitly approved private input method; the audit did not invent one or send the record to GitHub.

### P2 — CI did not require the existing route smoke check (fixed)

`pnpm routes:check` exercised SSR routes locally but was not included in `.github/workflows/ci.yml` or the CI-policy gate set. CI could therefore pass while the project's direct-route contract regressed. The check is now a required CI step, and `scripts/check_ci_policy.py` plus its tests reject removing it. The code change does not contact Cloudflare or expose production secrets.

### P2 — Local environment template contained obsolete deployment names (fixed)

`.env.example` listed an unused `CLOUDFLARE_ZONE_ID`, the superseded `SONG_ANALYSIS_R2_BUCKET`, and Cloudflare deployment values that local checks do not need. Those entries were removed. Deployment credentials remain documented as GitHub `production` environment secrets; the local template contains only optional ingestion settings.

### Informational — shared internal paths work as designed

The built app emits common assets under `/assets/` and TanStack Start server-function RPCs under the app-wide `/_serverFn/<id>` path. These are shared transport/build paths for the one app, not Loveless page or dataset URLs. The project page routes remain `/` and `/loveless/...`; analytical data stays at `/loveless/data/...`. The audit added this distinction to the architecture note so future projects reserve the framework path instead of treating it as a Loveless page route.

### Informational — GitHub controls are present; no reviewer is required

Public GitHub metadata confirms the `main` branch requires pull requests and the `Validate application and pipeline` status check, enforces the rule for administrators, disallows force pushes and deletion, and requires up-to-date checks. The required approving-review count is zero. The `production` environment has a branch policy for `main`; its secret values were not read. Production workflows are manual, main-only, serialized, and use the `production` environment. CI and data publication stay separate from code deployment; no staging option or hook bypass was found.

### Informational — the requested hostname has no public DNS answer yet

Public DNS currently returns `NXDOMAIN` for `projects.scottdraper.io`; the parent `scottdraper.io` zone is delegated to Cloudflare nameservers. There is no existing public A, AAAA, or CNAME answer to cut over at that hostname. After the Worker is deployed, the user can attach `projects.scottdraper.io` as a Cloudflare Custom Domain; Cloudflare then creates its DNS record and certificate. The account's zone state and dashboard configuration were not inspected.

## Runtime and pipeline evidence

- Local production Worker preview returned `200` for `/`, `/loveless`, `/loveless/` (redirect then `200`), and `/loveless/methodology`; unknown paths returned `404`.
- Emitted JavaScript and CSS assets under `/assets/` returned `200`; `/source.tar.gz` returned `200` and came from the exact audited Git commit. The archive contained no `pipeline/rights.json`, Parquet data, lyrics, or local environment secrets.
- The production server function `/_serverFn/<dataset-manifest-id>` returned `200` with the closed-state response. `/loveless/data/manifest.json` returned `503` because no dataset is published. These local checks do not prove the live Cloudflare binding, domain, or R2 behavior.
- The Worker config builds as production Worker `loveless` with `DATA` bound to private bucket `loveless-data`. The Worker data endpoint allowlists manifest-listed objects and supports ranges; publisher code validates rights and artifacts before first R2 access and promotes only through a conditional active-pointer update.
- Required checks passed after the CI/docs changes: pre-commit, Biome, TypeScript, 58 application tests, 17 CI-policy tests, route smoke, rights-closed pipeline validation, CI policy, dependency audit, production build, and `git diff --check`.

## User-owned steps to finish code hosting

1. In the existing Cloudflare Worker `loveless`, add the R2 binding variable `DATA` for bucket `loveless-data`; keep the bucket private.
2. Leave the deployment token scoped to `Individual Workers Editor` for `loveless`; remove any R2 bucket-item/object-read grant added during troubleshooting. Ensure the GitHub `CLOUDFLARE_ACCOUNT_ID` value names the account owning the Worker and bucket.
3. Retry the manual `Deploy to Cloudflare Workers` workflow on `main`. If it succeeds, add `projects.scottdraper.io` as the Worker's Custom Domain in the dashboard.
4. Keep the data workflow unused until its source-rights record can be supplied through a method the user has authorized. Code deployment does not require the dataset.

The code branch is not a production deployment. Cloudflare configuration, GitHub secret values, and production actions remain with the user.
