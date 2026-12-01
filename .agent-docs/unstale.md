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
