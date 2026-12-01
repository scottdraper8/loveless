# U08 scoped plan — production-only workflows

**Requirements:** `REQ-DEPLOY`, `REQ-PROD`, `REQ-R2`, `REQ-SECURITY`, `REQ-URL`, `REQ-CLEAN`

**Base:** `abdefc5` on `big-build/loveless-release/u08-prod-workflows` (clean isolated worktree)

**Input hashes:** brief `9791cc12ef23d9afde08ebd717e8d18b780082ab075a4aeb7676642de16d4b44`; work order `15ac790cda1001c462c23177855f68db6ae039e50868e15e0a3a4d87cc13205d`.

## Acceptance and work scope

- Keep CI and local validation non-publishing; production publication and Worker deployment are separate `workflow_dispatch` paths guarded to `refs/heads/main` and the single `production` GitHub environment.
- Run release rights/source checks, candidate generation, and U04 validation before `pipeline:publish-r2`; stop before S3/R2 calls for missing/denied rights or absent/invalid candidate. Pass publisher credentials only to the publication command. Preserve the publisher's immutable keys, conditional pointer promotion, and failure semantics.
- Keep code-only deployment independent from dataset publication. Create `public/source.tar.gz` from the exact checked-out deployment commit before `pnpm build`; pass Cloudflare credentials only to Wrangler deployment.
- Serialize both production operations under one shared group with `cancel-in-progress: false`; use explicit read-only GitHub permissions, full-SHA actions, pinned Harden-Runner and narrow egress.
- Retain exactly the production Worker `song-analysis` and its private `DATA` → `loveless-data` R2 binding; remove staging config and options.
- Add policy tests that reject trigger/ref/environment/concurrency/permission/action-pin/rights-gate/source-archive-order/staging regressions.

**Files:** `.github/workflows/{ci,deploy,refresh-data}.yml`, `wrangler.jsonc`, `scripts/{check_ci_policy.py,test_ci_policy.py}`, `.agent-docs/deployment.md`, `README.md`, and this scoped report.

**Out of scope:** executing workflows, Wrangler, Cloudflare APIs, R2, production deployment or publication; configuring accounts, resources, secrets, DNS, or GitHub settings; changing the shared manifest/ledger; changing pipeline publication semantics.

## Verification

Validate YAML syntax; run `python3 -B -m unittest scripts.test_ci_policy`, `python3 -B scripts/check_ci_policy.py`, `pre-commit run --all-files`, `pnpm lint`, `pnpm test`, `pnpm pipeline:validate`, `pnpm build`, and `git diff --check` as relevant. Do not run deployment/publication or external Cloudflare commands.

## Completion report

**Implemented requirements:** `REQ-DEPLOY`, `REQ-PROD`, `REQ-R2`, `REQ-SECURITY`, `REQ-URL`, `REQ-CLEAN`.

**Result:** CI remains a non-publishing PR/push check. Data publication and code deployment are separate manual workflows guarded to `main` and the production environment, share non-cancelling serialization, and use read-only GitHub permissions, immutable action SHAs, and block-mode Harden-Runner allowlists. The publisher's R2 credentials are scoped to the final publisher step; the bucket secret is checked against `loveless-data` before publication. Rights-record presence is required before candidate creation; U04 ingestion checks authorization before source fetch; the candidate must exist and pass validation before publisher invocation. The publisher retains its own fail-closed rights/artifact verification and conditional promotion behavior. Deployment creates a source archive from `github.sha` before building and passes Cloudflare credentials only to Wrangler. Wrangler now declares only the `song-analysis` production environment and its private `DATA` binding. The alternate package-level deploy command and unused config variable were removed.

**Verification:** `pnpm install --frozen-lockfile` passed; `pre-commit run --all-files` passed; `pnpm lint`, `pnpm typecheck`, `pnpm test` (58 tests), `pnpm pipeline:validate` (rights-closed, no artifacts), `pnpm build`, `python3 -B -m unittest scripts.test_ci_policy` (15 tests), `python3 -B scripts/check_ci_policy.py`, parsing all workflow YAML with PyYAML, and `git diff --check` passed. An initial pre-commit attempt before installing worktree dependencies failed because Biome was unavailable; the frozen install fixed that, and the full pre-commit run passed afterward.

**External boundary:** No workflow, Wrangler, Cloudflare API, R2, DNS, publication, or deployment was executed. The user still needs to protect `main` and require `Validate application and pipeline`, create the `production` GitHub environment restricted to `main`, add the five documented environment secrets (including `R2_BUCKET_NAME=loveless-data`), optionally configure required reviewers, record an authorized source-use decision in `pipeline/rights.json`, and perform Cloudflare account/bucket/route/token/DNS setup. No `pipeline/rights.json` is present, so the production data workflow currently fails before source fetch or any R2 write. Rights-closed code deployment builds without local analytical artifacts.

**Primary guidance checked:** [GitHub manual workflow dispatch](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow), [GitHub deployment environments and concurrency](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/control-deployments), and [StepSecurity Harden-Runner action and egress guidance](https://github.com/step-security/harden-runner/blob/main/README.md). Harden-Runner is pinned to v2.21.1 at `e14015d583714f6e62063499dc959a02595150a1`.
