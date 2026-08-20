# Agent resume: Degeneracy Tracker — UI rebuild required

## What this project is

A Billboard Hot 100 lyric analysis dashboard called **Degeneracy Tracker**. It
classifies relationship themes (attraction, dysfunction, commitment, lust,
other) in song lyrics and visualizes trends over 68 years of chart history.

## What works

The data pipeline is functional and should not be modified:

- **Lyric fetcher** (`pipeline/src/lyrics.ts`): Genius API + LRCLIB fallback
  with JSONL cache, promise-chain rate limiter (3 req/s), circuit breaker,
  exponential backoff. The user is running `pnpm pipeline:fetch-lyrics` to
  populate the cache (~10K of 33K songs processed as of last session).
- **Chart ingestion** (`pipeline/src/cli.ts`, `pipeline/src/sources.ts`):
  Downloads Billboard Hot 100 community data, validates, produces Parquet.
- **Analysis** (`pipeline/src/analysis.ts`, `pipeline/src/domain.ts`):
  Lexical classifier, per-songId caching, abstention handling.
- **DuckDB queries** (`src/lib/duckdb-query.ts`, `src/lib/duckdb.ts`):
  Browser-side DuckDB-WASM querying of the Parquet dataset. Supports
  year-range filtering, coverage queries, song row queries.
- **Data model** (`src/lib/data.ts`): Theme types, aggregate types, song rows.
- **Server data** (`src/server/dataset.ts`): Manifest and summary loading.

Run `BILLBOARD_INGEST_THROUGH_DATE=2026-08-20 pnpm pipeline:ingest` after the
lyric fetch completes to regenerate the dataset with full lyrics coverage.

## What failed — the UI

The previous agent attempted to style the frontend by hand-translating dbinfo's
Tailwind-based design system into plain CSS. This failed repeatedly:

- **Wrong spacing, colors, and layout** at every iteration. The agent kept
  approximating instead of copying. Every round looked different from dbinfo.
- **Components were approximations, not ports.** The agent wrote its own
  NeuToggle, ThemePicker, EChart wrapper, etc. instead of copying dbinfo's
  actual components. They looked and behaved differently.
- **No Tailwind.** dbinfo uses Tailwind v4 with `@tailwindcss/vite`. Without
  it, every `px-4`, `gap-6`, `rounded-lg`, `text-sm` had to be manually
  translated to CSS classes, and was consistently wrong.
- **Single-column layouts, hero sections, footers, status badges** — none of
  which dbinfo has. The agent kept adding UI elements that don't exist in the
  reference design.
- **"Songs in view" panel was broken** — showed unclassified songs with
  meaningless confidence percentages, duplicated entries, didn't respond to
  chart zoom interactions.
- **Chart colors were wrong.** Not using dbinfo's chart palette system.
- **The agent prioritized speed over correctness** despite being explicitly
  told multiple times to prioritize correctness.

## What the next agent must do

### The approach: take dbinfo, repurpose it

Do NOT try to recreate dbinfo's design from scratch. The correct approach:

1. **Add Tailwind v4**: Install `tailwindcss` and `@tailwindcss/vite`. Add the
   Tailwind Vite plugin to `vite.config.ts`.

2. **Copy dbinfo's CSS wholesale**: Take `/var/home/scott/Repos/dbinfo/src/shared/styles/app.css`
   with its `@theme` block, all CSS custom properties, `glass-surface` utility,
   `neu-well` utility, mesh background keyframes, and all three theme override
   blocks (`[data-theme="dark"]`, `[data-theme="high-contrast"]`).

3. **Copy dbinfo's SCSS partials**: `_variables.scss`, `_navbar.scss`,
   `_mesh-background.scss`, `_console-card.scss`. Add `sass-embedded` as a
   devDependency.

4. **Copy dbinfo's shared components verbatim** from
   `/var/home/scott/Repos/dbinfo/src/shared/`, adapting only import paths:
   - `components/charts/EChart.tsx` — generic EChart wrapper with auto-theming
   - `components/charts/KpiTile.tsx` and `KpiTileRow.tsx`
   - `components/layout/Panel.tsx` and `ConsoleGrid.tsx`
   - `components/layout/Navbar.tsx` (simplify: remove sidebar, auth, admin)
   - `components/layout/MeshBackground.tsx`
   - `components/ui/NeuToggle.tsx`
   - `components/ui/ThemePicker.tsx`
   - `components/ui/ChartPalettePicker.tsx`
   - `hooks/useTheme.tsx` (remove server sync)
   - `hooks/useChartPalette.tsx` (remove server sync)
   - `hooks/useSlidingIndicator.ts`
   - `hooks/useMeshBlobs.ts`
   - `lib/theme.ts`
   - `lib/chart-palette.ts`
   - `lib/echarts-theme.ts`
   - `lib/echarts-core.ts`

5. **Rewrite routes using those components with Tailwind utility classes:**

   `__root.tsx`: MeshBackground + ThemeProvider + ChartPaletteProvider + Navbar
   (brand: "Degeneracy Tracker", controls: ThemePicker only). No footer.

   `index.tsx`: Dashboard page with:
   - Page header: `h1` + subtitle, NeuToggle for year-end/weekly dataset
   - Controls bar: genre GlassSelect dropdown, ChartPalettePicker
   - KpiTileRow: songs classified, years, top theme, coverage %
   - Full-width Panel: theme prevalence stacked area (EChart) with dataZoom
   - ConsoleGrid (2-col): individual theme lines | coverage by year
   - ConsoleGrid (2-col): decade composition bars | top classified songs

6. **Remove** `src/styles/app.css` and all the hand-written CSS. Remove all the
   manually created components that approximated dbinfo's (the ones in
   `src/components/` and `src/lib/` that duplicate dbinfo functionality).

### Non-negotiable rules

- The sibling repo `/var/home/scott/Repos/dbinfo` is **read-only**. Do not
  modify it.
- **Do not approximate.** Copy components, then adapt imports. If a component
  uses a dependency this project doesn't have (e.g., TanStack Query, auth
  hooks), remove that specific dependency — don't rewrite the component.
- **Do not add elements dbinfo doesn't have.** No footer, no hero section, no
  status badges, no single-column layouts.
- **Pipeline code is off-limits.** Do not modify anything in `pipeline/src/`,
  `src/lib/duckdb*.ts`, `src/lib/data.ts`, or `src/server/dataset.ts`.
- **Correctness over speed.** The user explicitly and repeatedly stated this.
  Take the time to get spacing, colors, and layout right. Compare against
  dbinfo visually before declaring done.

## Environment

- Workspace: `/var/home/scott/Repos/degeneracy-tracker`
- Reference repo: `/var/home/scott/Repos/dbinfo` (read-only)
- Node: 26.x, pnpm 10.30.0
- Genius API key in `.env` (gitignored)
- Lyric cache in `.cache/song-analysis/` (gitignored)
- Generated data in `public/data/` (gitignored)

## Commands

```sh
pnpm install
pnpm dev --host 127.0.0.1     # start dev server
pnpm typecheck                 # type check
pnpm test                      # run tests
pnpm lint                      # lint
pnpm pipeline:fetch-lyrics     # fetch lyrics (needs GENIUS_ACCESS_TOKEN)
pnpm pipeline:ingest           # ingest with lyrics cache
pnpm pipeline:validate         # validate published dataset
```
