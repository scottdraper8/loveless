# Production Cloudflare setup

This project is designed for **one production Cloudflare Worker**. It serves the projects directory at `https://projects.scottdraper.io/` and the Loveless dashboard under `https://projects.scottdraper.io/loveless`. There is no staging Worker or staging deployment option.

This document describes the intended setup; it does not mean Cloudflare is configured. No account, DNS, token, bucket, GitHub secret, or live deployment has been changed by the project build.

## What the Worker will do

The Worker serves the directory and Loveless app from one TanStack Start deployment. The Loveless app runs DuckDB-WASM in the visitor's browser. When detailed data is permitted and published, the browser asks a same-origin `/loveless/...` endpoint for Parquet bytes. The Worker reads those bytes from a private R2 bucket and must support HTTP range requests; the browser never receives R2 credentials and the bucket is not made public.

Refresh and deployment are different actions. A data refresh must first pass the rights and data-quality gates, upload immutable versioned objects, verify their checksums, and only then switch the active manifest. A failed refresh must leave the previous release available. A code deployment must also pass CI. Unreviewed or denied source rights block dataset upload, promotion, and any deployment that includes unauthorized data; they do not block a code-only deployment that serves no dataset, once the user has configured and authorized it.

Until a source and its permitted public uses are documented, the app must display that authorized analytical evidence is unavailable. The code's AGPL license does not grant rights to chart data or lyrics. Full lyrics are never published.

## What you will eventually configure in Cloudflare

Wait until the repository's production configuration and user handoff name the final Worker and R2 binding. Then:

1. Select the Cloudflare account that owns `scottdraper.io`. Confirm whether that domain is already using Cloudflare DNS. If it is not, review the existing DNS and email records before changing nameservers at the registrar; that change affects the whole domain.
2. Create or use the **private production R2 bucket named `loveless-data`**. Do not enable public bucket access. The production Worker config binds it as `DATA`. Its active pointer is `published/manifest.json`; each release keeps immutable objects under `releases/<datasetVersion>/`, including its `manifest.json`, `song_analysis.parquet`, and `summary.json`.
3. Attach `projects.scottdraper.io` to the production Worker using the routing method documented by the final configuration. Both `/` and `/loveless` must reach that same application.
4. Create a narrowly scoped Cloudflare API token for the production deployment/publisher. Never use the Global API Key. Do not put the token in source files or chat.
5. In the GitHub repository's single `production` environment, add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as secrets. Add production approval protection if you want a second person to approve a release.
6. Review the rights record and release summary before manually starting any production data publication or Worker deployment. Test the production URL only after the route and binding are configured.

The build will provide the final exact Worker name, binding name, R2 keys, token permissions, GitHub settings, and command/workflow to use. Do not guess these values from older staging instructions.

## Local checks do not deploy

Code, fixtures, and mock-R2 tests can validate application behavior locally. They cannot prove that your account's DNS, Worker route, binding, caching, or production R2 byte-range behavior is correct. After you configure Cloudflare, perform the documented production smoke test. This build does not run that test for you or make the production deployment.

## Source archive served by the application

The shared footer links to `/source.tar.gz`. Before each production build, the deployment workflow must create `public/source.tar.gz` from the exact commit that it will deploy, then run `pnpm build`. For example, with `DEPLOY_COMMIT` set to the checked-out commit:

```sh
mkdir -p public
git archive --format=tar.gz --output=public/source.tar.gz "$DEPLOY_COMMIT"
pnpm build
```

Creating the archive first lets Vite include it at the linked path in the Worker assets. The workflow must use the same commit for the archive and the build; it must not reuse an archive from another revision. `public/source.tar.gz` is generated output and is ignored by Git. U08 must implement this production workflow step. The archive is source code, not an analytical data release, and it must not contain secrets or private datasets.

## Data endpoint and trusted publisher contract

The Worker serves only `GET` and `HEAD` at `/loveless/data/manifest.json` and manifest-listed `releases/<datasetVersion>/song_analysis.parquet` or `summary.json` keys. It reads the private `DATA` binding, validates the active pointer, and rejects unknown keys before reading a data object. It parses one byte range itself before making a ranged R2 call; malformed or multiple ranges return `416` without a full-file read. The endpoint supports ETag and Last-Modified revalidation and `If-Range`. R2 objects remain private; visitors receive no bucket credentials.

The trusted manual publisher is `pnpm pipeline:publish-r2`. It consumes the validated U04 candidate at `.cache/loveless-data/manifest.json` and `releases/<datasetVersion>/...`. It checks documented source rights, the candidate manifest, checksums, summary schema and counts, and the Parquet schema and row count before its first S3/R2 request. It writes immutable release keys and fetches each stored object to verify its actual byte size and SHA-256; retrying an existing version succeeds only when its bytes still match. It snapshots the active pointer before upload and changes it last with `If-Match` (or `If-None-Match: *` when absent). A competing promotion makes the compare-and-swap fail; the old release remains available for rollback. Failed uploads can leave unreachable immutable objects, but do not move the active pointer. To restore an earlier retained version, the trusted operator can run `pnpm pipeline:rollback-r2 <dataset-version>`; it checks recorded rights, stored manifest and object checksums, and changes the pointer with the same compare-and-swap rule.

U08's manually triggered production data workflow should run the normal pipeline validation first and invoke that CLI only after its authorized release gate. The CLI's exact environment contract is:

- `CLOUDFLARE_ACCOUNT_ID` — Cloudflare account ID used to construct `https://<account-id>.r2.cloudflarestorage.com`.
- `R2_BUCKET_NAME` — private production bucket name.
- `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` — narrowly scoped S3 API credentials supplied by the user through protected workflow secrets; never put them in the repo or Worker.
- `LOVELESS_RIGHTS_RECORD` — optional path to the source-rights record; defaults to `pipeline/rights.json`.

The Worker itself needs only the `DATA` R2 binding. It has no write route and does not receive the S3 publisher credentials. Local and mock verification do not establish Cloudflare's production routing, binding, conditional-write, or range behavior; those require the user's eventual smoke test.
