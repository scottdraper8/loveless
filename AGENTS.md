# Agent instructions

Before planning or changing this repository, read [`.agent-docs/loveless-build-brief.md`](.agent-docs/loveless-build-brief.md). Its requirement IDs are binding; preserve them in substantial-work plans and big-build manifests. Use the `big-build` skill for substantial work and follow its manifest, ledger, isolated integration, verification, and review process.

## Non-negotiable

- Keep the product production-only; do not add staging infrastructure or staging deploy options.
- Do not alter Cloudflare resources, DNS, credentials, GitHub secrets, or production deployments. The user performs that wiring.
- For any delegated work, use only the Luna model family. The root coordinator owns scheduling; agents must not delegate recursively.
- Do not run `git commit --no-verify`, `git -c core.hooksPath=/dev/null`, `SKIP=...`, or any equivalent hook bypass. Do not add inline lint/type/test suppressions to avoid fixing a finding. Investigate and fix the underlying issue. Any genuinely necessary exception must be narrow, explained, reviewed, and must not disable CI enforcement.
- Never weaken or skip required CI/pre-commit checks just to make a build pass. CI independently runs required checks.
- Do not commit secrets, credentials, full lyrics, or unlicensed data.
- Remove superseded code and stale guidance instead of retaining dead implementations or compatibility shims.
- User-facing documentation must use plain English for non-technical readers; keep technical agent policy here and in `.agent-docs/`.
- Treat tests as evidence for project-owned behavior, not as a coverage-count exercise. Follow the testing standard in the build brief. Mazarbul reference material was consulted but is not included; do not copy its text or treat its license as compatible with this project.
- License project-owned code under `AGPL-3.0-only` as stated in `package.json` and `LICENSE`. Preserve third-party notices, and never imply the software license grants rights to data, lyrics, or other content.
- For dependency/tooling review, use the initialized `unstale` integration in personal mode with model inference disabled. Review reports manually; do not auto-upgrade. Never use an unverified catalog URL, enable shared ledger mode, or commit personal decisions/review context. See `REQ-UNSTALE` in the build brief for metadata-disclosure constraints.

## Big-build persistence

For a substantial build, read the installed `big-build` skill and its orchestration/run-manifest references. Keep the source brief, manifest, and ledger in the existing `.agent-docs/` convention. Resume only after checking the source hash, base commit, integration branch, work-unit state, and verification evidence.
