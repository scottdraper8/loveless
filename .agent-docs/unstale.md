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

The setup mapped **22 direct dependencies** and checked local references; **one package remains queued** for coverage. Coverage reports **12 technologies with published changes, one awaiting results, and five source gaps**. These gaps mean coverage is incomplete, not that the packages are safe or defective.

`unstale advisories` found **13 of 75 advisories** calling for action among **369 locked package versions**; the listed action findings were four critical and nine high. The following triage is provisional and cross-checked against primary advisory and package sources:

| Package | Installed version | Advisory ID / CVE | Severity | Fixed version / status | Provisional reachability and sources |
|---|---:|---|---|---|---|
| React (Unstale match only) | 19.2.8 | CVE-2026-126187 | Critical | Unstale reported 19.2.9; conditional for this package | Likely false positive for direct `react`: affected packages are `react-server-dom-*`. The lockfile names `react-server-dom-rspack` only as an optional peer, with no resolved package or version; none is locked. Do not treat direct `react` or `react-dom` as confirmed affected. [OSV](https://osv.dev/vulnerability/CVE-2026-126187) · [npm React versions](https://www.npmjs.com/package/react?activeTab=versions) |
| `@tanstack/react-start` | 1.168.48 | GHSA-qx66-fv34-fjm8 | Critical | 1.168.60 published | Within affected range; direct package finding, though exploitability in this application is not established. [OSV](https://osv.dev/vulnerability/GHSA-qx66-fv34-fjm8) · [npm versions](https://www.npmjs.com/package/@tanstack/react-start?activeTab=versions) |
| `@tanstack/start-server-core` | 1.169.30 | GHSA-qx66-fv34-fjm8 | Critical | 1.169.39 published | Within affected range; transitive via TanStack Start. Application-level reachability remains unconfirmed. [OSV](https://osv.dev/vulnerability/GHSA-qx66-fv34-fjm8) · [npm versions](https://www.npmjs.com/package/@tanstack/start-server-core?activeTab=versions) |
| Vite | 8.2.1 | CVE-2026-140097 | Critical | Unstale reported 8.2.5 is not shown in registry metadata; 8.3.7 is published and fixed on the 8.3 line | Installed version is affected; reachability remains unconfirmed. Compatibility review is required because the confirmed fix is on the 8.3 line. [OSV](https://osv.dev/vulnerability/CVE-2026-140097) · [npm versions](https://www.npmjs.com/package/vite?activeTab=versions) · [Vite 8.3.7 release](https://github.com/vitejs/vite/releases/tag/v8.3.7) |
| Zod | 4.4.3 | GHSA-mrhx-c7xc-m3w5 | High | 4.6.6 published | Installed version is affected; application-level reachability remains unconfirmed. [OSV](https://osv.dev/vulnerability/GHSA-mrhx-c7xc-m3w5) · [npm versions](https://www.npmjs.com/package/zod?activeTab=versions) · [Zod 4.6.6 release](https://github.com/colinhacks/zod/releases/tag/v4.6.6) |

Other advisories may likewise have affected paths that were not found. All matches are leads, not proof that a vulnerable code path is reachable or an independent security audit. The deterministic digest and generated review batches surfaced upgrades, deprecations, and optional opportunities; assess each against actual usage and official evidence before deciding. No package, dependency, or lockfile changes were made.
