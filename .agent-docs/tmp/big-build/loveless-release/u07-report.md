# U07 scoped report

**Work unit:** U07 — License, visitor documentation, and stale-guidance cleanup

**Requirements:** `REQ-LICENSE`, `REQ-DATA-UX`, `REQ-TEST-METHOD`, `REQ-DOCS`, `REQ-CLEAN`, `REQ-PERSIST`

**Base:** `07638346f8ed077d201e9a73e78baec4f5c4de7a` on `big-build/loveless-release/u07-docs`

**Inputs:** source brief SHA-256 `9791cc12ef23d9afde08ebd717e8d18b780082ab075a4aeb7676642de16d4b44`; work-order SHA-256 `15ac790cda1001c462c23177855f68db6ae039e50868e15e0a3a4d87cc13205d`.

## Changes

- Added the complete GNU AGPL version 3 text from the Free Software Foundation's official plain-text distribution at <https://ftp.gnu.org/pub/gnu/Licenses/agpl-3.0.txt>. The copy is unmodified.
- Set `package.json` to `AGPL-3.0-only` and added the same SPDX identifier plus the 2026 copyright notice to authored TypeScript, TSX, Python, and SCSS files. The generated TanStack route tree is excluded.
- Added a shared, visible application notice with the copyright, license, warranty statement, link to the official license text, and `/source.tar.gz` source-code link.
- Replaced contributor/deployment setup content in README with visitor information that matches the `/`, `/loveless`, and `/loveless/methodology` routes and the current rights-closed state. It defines the annual-song and weekly-appearance views, their denominator and coverage distinction, and the limits of heuristic evidence.
- Rewrote the methodology page so an unclassified record is not described as a record without lyrics. It shows current sources and limitations only when an authorized release is present.
- Documented the production source-archive contract: U08 must create `public/source.tar.gz` from the exact deployed commit with `git archive` before `pnpm build`. The generated archive is ignored, and route checks assert its footer link.
- Removed obsolete setup and publication claims from README and corrected stale technical guidance in the architecture notes. Wrangler/workflow code and configuration remain outside U07 scope.
- Recorded the license source and Mazarbul review. The Mazarbul protocol and paper were consulted; no text was copied or adapted. No Mazarbul-derived testing guidance was added because reuse terms were not established and the inspected repository contains a Sustainable Use License.

## Verification

- `pnpm install --frozen-lockfile` — passed; no lockfile or dependency changes.
- `pnpm lint` — passed, 72 files checked.
- `pnpm test` — passed, 18 files and 58 tests.
- `pnpm typecheck` — passed.
- `pnpm routes:check` — passed for `/`, `/loveless`, `/loveless/methodology`, `/loveless/`, and an unknown path. The app reported that no authorized analytical dataset is available.
- `pnpm build` — passed for client and Worker SSR bundles.
- License/SPDX check — passed: official complete AGPL-3 text markers present, package SPDX value matches, and all 64 authored source files checked have `AGPL-3.0-only`; generated route tree excluded.
- Markdown link check — passed for six visitor and technical documents checked.
- Stale visitor-guidance search — passed for GitHub Pages, static export, old dashboard route, staging Worker name, old `public/data` path, and outdated full-release claims in the visitor and architecture documents.
- `git diff --check` — passed.
- Licensing follow-up: `pnpm lint`, `pnpm routes:check` (including the `/source.tar.gz` footer-link assertion), and `pnpm build` passed; `git check-ignore -v public/source.tar.gz` confirmed the generated archive is ignored.

## Boundaries

No chart dataset, lyrics, or third-party reference prose was added. The license applies to Loveless project code and does not grant data or lyric rights. The user still handles Cloudflare setup, source rights, and any future publication. U08 remains responsible for production-only Wrangler/workflow changes.
