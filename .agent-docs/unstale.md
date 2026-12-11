# Unstale dependency review

## Setup and commands

Verified CLI: **Unstale 0.3.1**. The official operations documentation identifies `https://api.unstale.sh` as the default catalog ([primary source](https://github.com/vuca-dev/unstale/blob/main/docs/operations/demand-report.md)). The CLI's help wording was narrower, so an exact-version disposable probe confirmed the official default without disclosing package data: installed 0.3.1, `--mode personal`, `--inference none`, `--wait 0`, and `UNSTALE_NO_REGISTRY=1`; it exited successfully and recorded that catalog URL. The repository setup below was then run without `UNSTALE_NO_REGISTRY`, as authorized, to perform the dependency review:

```sh
unstale --version
unstale init --mode personal --inference none --wait 0 --yes
```

Useful follow-up commands (the reports are review material, not upgrade instructions):

```sh
unstale status --no-animation
unstale advisories
unstale report
unstale digest
unstale review
```

`status` checks/updates public coverage; `advisories` queries lockfile package versions against OSV; `digest` is deterministic and needs no network/model; `review` prepares upgrade and opportunity batches from the available catalog; `report` shows the saved onboarding report. Inspect recommendations manually and check affected code and upstream evidence. Make changes only in a separate reviewed work unit; never auto-upgrade or create PRs. Keep personal ledger, decisions, and generated review context out of Git.

## Privacy and integration hygiene

The authorized metadata flow is public package identities to Unstale for coverage and package names/versions to OSV for advisory matching. No code or file paths are authorized for disclosure; do not send private data. Release-note model inference is set to `none` and was not used.

The CLI generated Claude, Codex, OpenCode, and `.agents` review integrations. They were inspected and removed: this repository uses Pi, and the generated `.agents` skill had no clear license notice. Personal `.unstale/` state remains ignored by Git; do not add it to version control. Do not overwrite pre-existing configuration.

## Results and limitations

The initial U10 review covered an earlier lockfile with **369 package versions**. After the planned dependency updates, the final review on **2026-12-01** covered **378 locked package versions**. `unstale status --no-animation` mapped **22 direct dependencies**, with **one package queued for coverage**, **12 technologies reporting changes**, and **five source gaps**. These gaps mean coverage is incomplete; they do not show that a package is safe or defective.

`unstale advisories` reported **0 of 0 advisories calling for action** under its published criteria on the final lockfile. `pnpm audit --audit-level=high` reported no known vulnerabilities. Unstale's action count is a filtered result, not proof that no vulnerability exists. Its status command listed eight package upgrade candidates for manual consideration; none was applied because the report did not establish a necessary security fix for the versions currently pinned. No dependency or lockfile changes were made during this final review.

## Release review (2026-12-11)

The release lockfile was reviewed again after the song-evidence release merged. This run covered **359 locked package versions**, with **12 technologies reporting published changes** and **seven source gaps**. `unstale advisories` reported **0 of 0 advisories calling for action**, and `pnpm audit --audit-level=high` again found no known vulnerabilities. The ranked upgrade candidates (Biome, Wrangler, Vitest, React, React DOM, `@cloudflare/vite-plugin`) each named advisories whose affected path was not found in this code; none was applied, because no reachable security fix was established and the repository pins exact versions deliberately.

The review did find one deprecation in effect: TypeScript now deprecates `baseUrl` as a module-resolution root. `tsconfig.json` carried `baseUrl` together with `"ignoreDeprecations": "6.0"`, a config-level suppression that hid the warning. Both were removed. The existing `paths` entry resolves relative to the tsconfig directory, which is how TypeScript and Vite's `resolve.tsconfigPaths` read it, so `~/...` imports are unchanged. Typecheck, all 91 tests, and the production build pass without the suppression.

`unstale init` regenerated its Claude, Codex, OpenCode, and `.agents` integrations and `.unstale/` state on this run. They were inspected and removed again, as before; the repository tracks none of them.

## Release audit follow-up

The production PR's `pnpm audit --audit-level=high` later reported GitHub-reviewed [GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr) in transitive `ws@8.21.0`, used by `@cloudflare/vite-plugin` and Miniflare. The advisory identifies `ws@8.23.0` as patched. Unstale's filtered advisory count did not surface this transitive development-tool finding, so the audit result was reviewed directly against the official advisory. A root pnpm override now pins `ws` to `8.23.0`; the lockfile resolves both dependency paths to that patched version and `pnpm audit --audit-level=high` passes. No other Unstale upgrade candidates were applied.
