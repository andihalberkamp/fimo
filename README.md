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
| Sentry error monitoring | Skeleton |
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

Register the schema from `sanity/legalPage.ts` in your Sanity Studio and create two documents with the slugs `imprint` and `terms`. Until they exist, the pages show a placeholder.

### Deploy on Vercel

Import the repository in Vercel and add the variables above. Mark them as **Sensitive**. Never commit `.env*` files (they are in `.gitignore`).

## Security notes

- **Bank PINs are never stored.** They are entered per request, sent to the bank via FinTS and discarded.
- Keep all secrets in Vercel environment variables, not in the repo.
- If a bank asks for a TAN while fetching data, the fetch fails for now; TAN entry is not supported yet.
- Errors may be sent to Sentry. Check that no sensitive data is included before enabling it in production.

## Project structure

```
db/                SQL schema and migration
docs/              Requirements
sanity/            Sanity schema for legal pages
src/app/           Pages: dashboard, invoices, accounts, login, imprint/terms, API
src/components/    UI components
src/lib/           Database, auth, Sanity, invoices
src/lib/banks/     BankAdapter interface and FinTS implementation
```

## Roadmap

1. Phase 1: skeleton, login, invoices, dashboard, Sentry, Sanity (done, untested)
2. Phase 2: matching transactions to invoices, scheduled transfers, balance trigger, TAN handling
3. Phase 3: Hotmail import, notifications, photo capture, Amazon invoice emails
