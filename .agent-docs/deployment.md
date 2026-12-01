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
2. Create or use a **private production R2 bucket**. Do not enable public bucket access. The final Worker configuration will identify the bucket binding and object-key layout.
3. Attach `projects.scottdraper.io` to the production Worker using the routing method documented by the final configuration. Both `/` and `/loveless` must reach that same application.
4. Create a narrowly scoped Cloudflare API token for the production deployment/publisher. Never use the Global API Key. Do not put the token in source files or chat.
5. In the GitHub repository's single `production` environment, add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as secrets. Add production approval protection if you want a second person to approve a release.
6. Review the rights record and release summary before manually starting any production data publication or Worker deployment. Test the production URL only after the route and binding are configured.

The build will provide the final exact Worker name, binding name, R2 keys, token permissions, GitHub settings, and command/workflow to use. Do not guess these values from older staging instructions.

## Local checks do not deploy

Code, fixtures, and mock-R2 tests can validate application behavior locally. They cannot prove that your account's DNS, Worker route, binding, caching, or production R2 byte-range behavior is correct. After you configure Cloudflare, perform the documented production smoke test. This build does not run that test for you or make the production deployment.
