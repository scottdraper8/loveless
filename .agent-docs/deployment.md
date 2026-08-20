# Deployment gate

Local development and community chart ingestion do not require Cloudflare credentials.
Production deployment is deliberately manual until the account, domain, and
secrets have been configured.

## Required user actions

1. Create or select the Cloudflare account.
2. Add the production zone and confirm nameservers/DNS ownership.
3. Choose the application hostname, for example `songs.example.com`.
4. Create staging and production Workers environments.
5. Create an R2 bucket and prefixes for `raw/`, `validated/`, and `published/`.
6. Create a scoped Cloudflare API token with only the Worker/R2/DNS permissions
   required by the selected deployment workflow.
7. Add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as GitHub environment
   secrets in both `staging` and `production`.
8. Add an environment protection rule requiring approval for production.
9. Configure the custom domain/route after the staging Worker smoke test passes.
10. Only then enable live-source credentials and the production refresh workflow.

## Data refresh gate

The scheduled workflow now validates and ingests the community chart metadata
history. Publishing lyric-backed theme analysis or enabling a lyric refresh
requires, in addition to the Cloudflare setup above:

1. A continued review of the community source's terms, cadence, and data
   quality. This project does not assume that public chart pages may be scraped.
2. A licensed lyric source or an approved analysis provider, with credentials
   stored as environment secrets and a decision about whether only derived
   scores may be published.
3. A source-specific cadence, retention policy, and failure policy. A failed
   refresh must leave the last validated dataset serving rather than publishing
   a partial result.
4. A staging refresh and validation run before production promotion.

The pipeline's community source, normalization, analysis, quality, Parquet, and
manifest boundaries are connected for local and scheduled chart ingestion. The
lyric source and rights choices remain intentionally unguessed in code; missing
lyrics are published as explicit abstentions.

The repository must never contain the API token, account token, lyric-source
credentials, or model-provider credentials. Keep local values in `.env` and
GitHub values in environment-scoped secrets.

## Deployment commands

```sh
pnpm dev
pnpm build
pnpm wrangler dev
pnpm wrangler deploy --env staging
```

The deployment workflow ingests and validates the community chart metadata
before building the Worker. Lyric-backed analysis and R2 publication remain
gated on the source, rights, and Cloudflare setup above.
