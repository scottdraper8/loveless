# Production Cloudflare setup

This project is designed for **one production Cloudflare Worker**. It serves the projects directory at `https://projects.scottdraper.io/` and the Loveless dashboard under `https://projects.scottdraper.io/loveless`. There is no staging Worker or staging deployment option.

This document describes the setup and the controls it needs. Reading it does not change Cloudflare or GitHub settings; each resource, secret, DNS change, and deployment must be configured through its service.

## What the Worker will do

The Worker serves the directory and Loveless app from one TanStack Start deployment. The Loveless app runs DuckDB-WASM in the visitor's browser. When detailed data is permitted and published, the browser asks a same-origin `/loveless/...` endpoint for Parquet bytes. The Worker reads those bytes from a private R2 bucket and must support HTTP range requests; the browser never receives R2 credentials and the bucket is not made public.

Refresh and deployment are different actions. A data refresh must first pass the rights and data-quality gates, upload immutable versioned objects, verify their checksums, and only then switch the active manifest. A failed refresh must leave the previous release available. A code deployment must also pass CI. Unreviewed or denied source rights block dataset upload, promotion, and any deployment that includes unauthorized data; they do not block a code-only deployment that serves no dataset, once the user has configured and authorized it.

Until a source and its permitted public uses are documented, the app must display that authorized analytical evidence is unavailable. The code's AGPL license does not grant rights to chart data or lyrics. Full lyrics are never published.

## What you will eventually configure in Cloudflare

The production configuration is ready for you to wire up. Complete these steps when you are ready to configure Cloudflare and GitHub:

1. Select the Cloudflare account that owns `scottdraper.io`. Confirm whether that domain is already using Cloudflare DNS. If it is not, review the existing DNS and email records before changing nameservers at the registrar; that change affects the whole domain.
2. Create or use the **private production R2 bucket named `loveless-data`**. Do not enable public bucket access. The production Worker config binds it as `DATA`. Its active pointer is `published/manifest.json`; each release keeps immutable objects under `releases/<datasetVersion>/`, including its `manifest.json`, `song_analysis.parquet`, and `summary.json`.
3. In Workers & Pages, choose **Create application > Start with Hello World!**, name the Worker `loveless`, and deploy it. This creates the Worker so GitHub can use a token scoped only to that Worker. Before the first GitHub deployment, add an R2 bucket binding to this Worker with the variable name `DATA` and bucket `loveless-data`. Keep the bucket private. Wrangler can then match the configured binding to the existing Worker binding instead of checking the bucket through a separate R2 API request. Leave the temporary `workers.dev` address alone; attach the production domain after the GitHub deployment replaces the starter app. If you instead let Wrangler create a missing Worker, the first deployment token needs **Workers Admin** at the Workers product scope; replace it with a Worker-scoped token afterward. Never use the Global API Key. For data publishing, create separate R2 S3 credentials with **Object Read & Write** access scoped only to `loveless-data`. Do not put credentials in source files or chat.
4. In the GitHub repository, protect `main` and require the CI check `Validate application and pipeline` before changes can merge. Create one `production` environment, restrict it to `main`, and add `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, and `R2_SECRET_ACCESS_KEY` as environment secrets. The deploy workflow uses the Cloudflare token and account ID. The data workflow uses the account ID, bucket name, and R2 credentials. `CLOUDFLARE_ACCOUNT_ID` and `R2_BUCKET_NAME` are identifiers rather than passwords, but this repository reads them from GitHub secrets. Set `R2_BUCKET_NAME` to exactly `loveless-data`. Configure required reviewers if another person must approve production work.
5. Create an account-owned Cloudflare API token with **Individual Workers Editor** scoped to the existing Worker `loveless`. Add it as the GitHub `production` environment secret `CLOUDFLARE_API_TOKEN`. If you edit the existing token and Cloudflare keeps its value, the secret does not need replacing; if you create a replacement token, update the secret without sharing its value. The deployment token should not have R2 object-read or object-write access.

   The latest failed deployment log showed Wrangler requesting `/accounts/<account-id>/r2/buckets/loveless-data` and receiving authentication error 10000. Wrangler 4.124.0 performs this request when the configured R2 binding is not already present in the Worker settings. Its resource check first reuses a matching binding already on the Worker; otherwise it asks the R2 API whether the bucket exists. Cloudflare's current Workers guidance says an existing Worker Editor role is sufficient to deploy a Worker with an R2 binding and does not require separate bound-resource permissions. The token editor shown during setup does not offer a metadata-only R2 permission. Pre-adding the exact `DATA` → `loveless-data` binding in the dashboard is therefore the narrow setup to try; do not widen the token to `Workers R2 Storage Read` or bucket-item access. Confirm that `CLOUDFLARE_ACCOUNT_ID` names the account that owns both the Worker and bucket. If deployment still fails after confirming that account and binding, stop and resolve the permission mismatch with Cloudflare rather than adding object access. Then start the deployment workflow manually from `main`; it deploys application code only.
6. After the Worker exists, attach `projects.scottdraper.io` as its **Custom Domain**. Check whether that hostname already has a DNS record or serves a site before changing it. An existing CNAME must be handled before Cloudflare can add the Custom Domain, so plan a cutover first if it is in use. Cloudflare creates the DNS record and certificate; all paths on the hostname, including `/` and `/loveless`, go to the Worker. See [Cloudflare's Custom Domains guide](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/).
7. Review and record source permissions in `pipeline/rights.json` before starting a data release. The manual publication workflow checks those permissions and validates the candidate before any R2 write; missing or denied permissions stop the run. The data workflow publishes a validated immutable release and then promotes its active pointer. It is separate from code deployment and does not create the Worker. The current public repository does not contain `pipeline/rights.json`, so data publication remains blocked before source fetching or R2 access. Do not add a confidential rights record to this public repository unless its disclosure is authorized; the code deployment can run while the dashboard remains rights-closed.

The workflows are manually triggered and restricted to `main`; both share one non-cancelling production concurrency group. GitHub environment protection and environment secrets apply only after the job passes the environment's protection rules. Production workflows do not run on pull requests, pushes, schedules, or forks. CI and local checks do not receive production secrets.

## Local checks do not deploy

Code, fixtures, and mock-R2 tests can validate application behavior locally. They cannot prove that your account's DNS, Worker route, binding, caching, or production R2 byte-range behavior is correct. After the deployment succeeds and you attach the custom domain, perform the documented production smoke test. A code deployment does not upload or publish an analytical dataset.

## Source archive served by the application

The shared footer links to `/source.tar.gz`. Before each production build, the deployment workflow must create `public/source.tar.gz` from the exact commit that it will deploy, then run `pnpm build`. For example, with `DEPLOY_COMMIT` set to the checked-out commit:

```sh
mkdir -p public
git archive --format=tar.gz --output=public/source.tar.gz "$DEPLOY_COMMIT"
pnpm build
```

Creating the archive first lets Vite include it at the linked path in the Worker assets. The workflow uses the same commit for the archive and the build; it does not reuse an archive from another revision. `public/source.tar.gz` is generated output and is ignored by Git. The archive is source code, not an analytical data release, and it must not contain secrets or private datasets.

## Data endpoint and trusted publisher contract

The Worker serves only `GET` and `HEAD` at `/loveless/data/manifest.json` and manifest-listed `releases/<datasetVersion>/song_analysis.parquet` or `summary.json` keys. It reads the private `DATA` binding, validates the active pointer, and rejects unknown keys before reading a data object. It parses one byte range itself before making a ranged R2 call; malformed or multiple ranges return `416` without a full-file read. The endpoint supports ETag and Last-Modified revalidation and `If-Range`. R2 objects remain private; visitors receive no bucket credentials.

The trusted manual publisher is `pnpm pipeline:publish-r2`. It consumes the validated U04 candidate at `.cache/loveless-data/manifest.json` and `releases/<datasetVersion>/...`. It checks documented source rights, the candidate manifest, checksums, summary schema and counts, and the Parquet schema and row count before its first S3/R2 request. It writes immutable release keys and fetches each stored object to verify its actual byte size and SHA-256; retrying an existing version succeeds only when its bytes still match. It snapshots the active pointer before upload and changes it last with `If-Match` (or `If-None-Match: *` when absent). A competing promotion makes the compare-and-swap fail; the old release remains available for rollback. Failed uploads can leave unreachable immutable objects, but do not move the active pointer. To restore an earlier retained version, the trusted operator can run `pnpm pipeline:rollback-r2 <dataset-version>`; it checks recorded rights, stored manifest and object checksums, and changes the pointer with the same compare-and-swap rule.

The manual production data workflow builds a candidate only after the source-rights gate passes. It checks for that candidate, runs `pnpm pipeline:validate`, confirms that the target bucket is exactly `loveless-data`, then invokes the publisher. The publisher validates rights, checksums, schemas, and artifact counts again before its first S3/R2 request. Its environment contract is:

- `CLOUDFLARE_ACCOUNT_ID` — Cloudflare account ID used to construct `https://<account-id>.r2.cloudflarestorage.com`.
- `R2_BUCKET_NAME` — private production bucket name.
- `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` — narrowly scoped S3 API credentials supplied by the user through protected workflow secrets; never put them in the repo or Worker.
- `LOVELESS_RIGHTS_RECORD` — optional path for direct trusted CLI use; defaults to `pipeline/rights.json`. The production workflow uses that default path for all rights checks.

The Worker itself needs only the `DATA` R2 binding. It has no write route and does not receive the S3 publisher credentials. Local and mock verification do not establish Cloudflare's production routing, binding, conditional-write, or range behavior; those require the user's eventual smoke test.
