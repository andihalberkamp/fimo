# Fimo

<p align="center"><img src="public/logo.svg" alt="fimo" height="72"></p>

**fimo** (financial monitoring) is a private web app for collecting invoices, preparing payments and keeping an overview of your bank accounts. It is built for a single user.

> **Status: early development.** Nothing has been built or tested end to end yet. See [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) for the full scope and decisions.

## Features

| Area | Status |
|------|--------|
| Password login (single user) | Implemented, untested |
| Invoices: create, list, mark as paid | Implemented, untested |
| Dashboard (open total, due soon, paid this month) | Implemented, untested |
| Read-only bank access via FinTS (Postbank, UniCredit) | Implemented, untested against a real bank |
| Imprint and terms pages from Sanity | Implemented, untested |
| Sentry error monitoring | SDK configured; live verification pending |
| Scheduled transfers, balance trigger | Planned (Phase 2) |
| Hotmail invoice import, notifications, photo capture, Amazon emails | Planned (Phase 3) |

Transfers need a TAN from you (PSD2), so fimo will only *prepare* transfers and notify you. It will never pay fully automatically.

## Tech stack

Next.js (App Router), TypeScript, Neon (Postgres), Sanity, Sentry, `fints-lib`, deployed on Vercel.

## Getting started

```bash
npm install
cp .env.example .env.local   # then fill in the values
npm run dev
```

Open http://localhost:3000. You will be asked for the password you set in `APP_PASSWORD`.

### Environment variables

| Variable | Purpose |
|----------|---------|
| `APP_PASSWORD` | Login password |
| `SESSION_SECRET` | Long random string used to sign the session |
| `DATABASE_URL` | Neon connection string |
| `NEXT_PUBLIC_SENTRY_DSN` | Sentry DSN (optional) |
| `NEXT_PUBLIC_SANITY_PROJECT_ID`, `NEXT_PUBLIC_SANITY_DATASET` | Sanity project for the legal pages |
| `FINTS_PRODUCT_ID` | FinTS product registration ID |
| `POSTBANK_FINTS_URL`, `_USER`, `_BLZ` | FinTS settings for Postbank |
| `UNICREDIT_FINTS_URL`, `_USER`, `_BLZ` | FinTS settings for UniCredit |

The bank code (BLZ) is part of your IBAN (characters 5 to 12). Look up the FinTS URL in your bank's online banking help.

### Database

Create a Neon project and run `db/schema.sql` in its SQL editor. If you ran an older German version of the schema, run `db/migrate-to-english.sql` instead.

### Sanity (imprint and terms)

The standalone Studio lives in `../studio-fimo`, alongside this app. It uses project `2pbg2d8v` and dataset `production`; there is no embedded `/studio` route.

Run the Studio in a separate terminal:

```bash
cd ../studio-fimo
npm install
npm run dev
```

Open http://localhost:3333 and create two **Legal page** documents with the slugs `imprint` and `terms`, then publish them. The app reads published content at `/imprint` and `/terms`, with a five-minute revalidation interval. Until documents exist, those pages show a placeholder.

The app's `.env.local` needs:

```dotenv
NEXT_PUBLIC_SANITY_PROJECT_ID=2pbg2d8v
NEXT_PUBLIC_SANITY_DATASET=production
```

The public dataset needs no read token. Local CORS origins are configured for http://localhost:3000 and http://localhost:3333.

Schema files are maintained in `../studio-fimo/schemaTypes`. After changing a schema or a frontend GROQ query, run `npm run typegen` in the Studio to regenerate this app's `sanity.types.ts`. Run `npm run schema:deploy` there to upload schema changes. The sibling Studio is outside this app's Git repository and needs its own version control and deployment.

### Deploy on Vercel

Import the repository in Vercel and add the variables above. Mark them as **Sensitive**. Never commit `.env*` files (they are in `.gitignore`).

### Sentry

The browser, Node.js server and edge middleware use `demicampo/fimo`. Set `NEXT_PUBLIC_SENTRY_DSN` in `.env.local` and in Vercel before building. Leave it empty to run without sending telemetry.

The SDK captures errors and samples all traces in development and 10% in production. Logs sent with `Sentry.logger` use the SDK's default log capture; console logging is not enabled. Session Replay samples 10% of sessions and all sessions with errors, with text and inputs masked and media blocked. Automatic collection of user identity, cookies, HTTP headers/bodies, URL query values, database values and local variables is disabled. Error messages and manually attached context still need to exclude financial data and credentials.

For readable production stack traces, set a build-time `SENTRY_AUTH_TOKEN` for **demicampo** with source-map upload permissions. Keep it out of `NEXT_PUBLIC_*` variables and Git. `next build` uploads source maps and identifies the release from the Git commit (or `SENTRY_RELEASE` when supplied). Vercel's public environment identifies preview and production events; other hosts use `NODE_ENV`.

After deployment, verify a new error in Sentry before relying on production monitoring. Local verification does not prove that the deployed environment has its DSN and upload token configured.

## Security notes

- **Bank PINs are never stored.** They are entered per request, sent to the bank via FinTS and discarded.
- Keep all secrets in Vercel environment variables, not in the repo.
- If a bank asks for a TAN while fetching data, the fetch fails for now; TAN entry is not supported yet.
- Errors may be sent to Sentry. Check that no sensitive data is included before enabling it in production.

## Project structure

```
db/                SQL schema and migration
docs/              Requirements
../studio-fimo/    Standalone Sanity Studio and legal-page schema
sanity.types.ts    Generated Sanity schema and query types
src/app/           Pages: dashboard, invoices, accounts, login, imprint/terms, API
src/components/    UI components
src/lib/           Database, auth, Sanity, invoices
src/lib/banks/     BankAdapter interface and FinTS implementation
```

## Roadmap

1. Phase 1: skeleton, login, invoices, dashboard, Sentry, Sanity (done, untested)
2. Phase 2: matching transactions to invoices, scheduled transfers, balance trigger, TAN handling
3. Phase 3: Hotmail import, notifications, photo capture, Amazon invoice emails
