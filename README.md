# Fimo

<p align="center"><img src="public/logo.svg" alt="fimo" height="72"></p>

**fimo** (financial monitoring) is a private web app for collecting invoices, preparing payments and keeping an overview of your bank accounts. It is built for a single user.

> **Status: early development.** Nothing has been built or tested end to end yet. See [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) for the full scope and decisions.

## Features

| Area | Status |
|------|--------|
| Google and password login (single user) | Implemented; live Google verification pending |
| Invoices: create, list, mark as paid | Implemented, untested |
| Dashboard (open total, due soon, paid this month) | Implemented, untested |
| Read-only bank access via FinTS (Postbank, UniCredit), with TAN and app approval | Implemented; Postbank accepts the product ID anonymously, UniCredit still returns 9078 |
| Imprint and terms pages from Sanity | Implemented, untested |
| Sentry error monitoring | SDK configured; live verification pending |
| Scheduled transfers, balance trigger | Planned (Phase 2) |
| Hotmail invoice import, notifications, photo capture, Amazon emails | Planned (Phase 3) |

Transfers need a TAN from you (PSD2), so fimo will only *prepare* transfers and notify you. It will never pay fully automatically.

## Tech stack

Next.js (App Router), TypeScript, Neon (Postgres), Sanity, Sentry, [`lib-fints`](https://github.com/robocode13/lib-fints), deployed on Vercel.

## Getting started

```bash
npm install
cp .env.example .env.local   # then fill in the values
npm run dev
```

Open http://localhost:3000. Sign in with the password you set in `APP_PASSWORD`, or configure Google sign-in below. Leave `APP_PASSWORD` empty to use Google only.

### Environment variables

| Variable | Purpose |
|----------|---------|
| `APP_PASSWORD` | Optional login password; leave empty for Google only |
| `SESSION_SECRET` | Required long random secret used to encrypt sessions |
| `NEXTAUTH_URL` | Canonical app URL, e.g. `http://localhost:3000` or your production HTTPS origin |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google OAuth web application credentials (optional) |
| `GOOGLE_ALLOWED_EMAIL` | The one verified Google email allowed to access this private app |
| `DATABASE_URL` | Neon connection string |
| `NEXT_PUBLIC_SENTRY_DSN` | Sentry DSN (optional) |
| `NEXT_PUBLIC_SANITY_PROJECT_ID`, `NEXT_PUBLIC_SANITY_DATASET` | Sanity project for the legal pages |
| `FINTS_PRODUCT_ID` | FinTS product registration ID |
| `POSTBANK_FINTS_URL`, `_USER`, `_BLZ` | FinTS settings for Postbank |
| `UNICREDIT_FINTS_URL`, `_USER`, `_BLZ` | FinTS settings for UniCredit |

The bank code (BLZ) is part of your IBAN (characters 5 to 12). Look up the FinTS URL in your bank's online banking help.

`FINTS_PRODUCT_ID` must contain the product registration number issued for Fimo through the [official FinTS registration process](https://www.fints.org/de/hersteller/produktregistrierung). The bank's return code `9078` means that it rejected the software registration; `3079` asks you to contact the software provider. Replace an example or unrecognized ID with the assigned registration number and restart the app. The app reports this configuration problem explicitly without logging the product ID or bank credentials.

### Bank access (FinTS)

`/accounts` fetches the last 30 days of statements for every account with statement access (up to five). Each fetch runs these steps, and each one is a separate FinTS dialog and login with your PIN:

1. `sync_initial`: first synchronization; the bank returns its parameters and the TAN methods allowed for your login (code 3920).
2. `sync_tan_method`: second synchronization with the chosen TAN method (or the first one offered); the bank returns your accounts.
3. `statements_1`, `statements_2`, …: statements per account (CAMT preferred, MT940 otherwise).

If the bank asks for strong customer authentication at any step, the page shows the challenge. For app approval (Postbank BestSign-Push, UniCredit pushTAN), approve in the banking app; the page checks the status at the interval the bank specifies. For other methods, enter the TAN. A pending step is kept in server memory for 5 minutes. On Vercel, a continuation can reach a different instance and then fails with "TAN step expired"; start the fetch again in that case.

The TAN method and medium dropdowns fill in after the first fetch and are remembered per bank in the browser. The **Bank messages** panel lists every return code and text the bank sent, per step. Answers from TAN continuations are listed under `<step>_tan`.

Return codes seen so far:

| Code | Meaning | What to do |
|------|---------|------------|
| 9078, 3079 | The bank does not (yet) know the product ID | Wait until the bank adopts the registration; check `FINTS_PRODUCT_ID` |
| 9050 | Some part of the message failed | Look at the other codes in the same step |
| 9210 | Order rejected; often "synchronize first" | Fixed by the two synchronization steps above; if it persists, note the step and text |
| 9942, 9340, 9931 | PIN wrong or access locked | Do not retry; check the PIN in the bank's own app |

To check whether a bank accepts the product ID without using your PIN, run `npm run fints:probe -- postbank` (or `unicredit`). It synchronizes anonymously, without login name or PIN, so it cannot count as a failed login, and prints the bank's answers and supported TAN methods.

### Google sign-in

Create an OAuth client of type **Web application** in [Google Cloud Console](https://console.cloud.google.com/apis/credentials), configure its consent screen, and add your Google account as a test user if the app is in testing mode. Register these authorized redirect URIs:

- `http://localhost:3000/api/auth/callback/google`
- `https://demicampo.de/api/auth/callback/google`

These URLs follow the [NextAuth Google provider setup](https://next-auth.js.org/providers/google). Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_ALLOWED_EMAIL`, `SESSION_SECRET` and `NEXTAUTH_URL` locally and in Vercel, then restart/redeploy. Google sign-in stays disabled until its credentials, allowed email and session secret are present. Other Google accounts and unverified emails are rejected.

Use `NEXTAUTH_URL=https://demicampo.de` in production and `http://localhost:3000` locally. Redirect URIs must be registered in addition to JavaScript origins.

Both sign-in methods use encrypted, HTTP-only sessions lasting seven days, with secure cookies over HTTPS. No Google access or refresh tokens are stored. Existing password sessions are invalidated by this change; sign in again. Use **Sign out** in the footer to clear your session. Rotate `SESSION_SECRET` to invalidate all sessions immediately, including after changing the allowed email or password.

Run `npm test` for authentication checks and `npx tsc --noEmit` for type checking. A full Google sign-in must also be checked with real OAuth credentials and the registered callback URL.

### Database

Create a Neon project and run `npm run db:setup` (or paste `scripts/db/schema.sql` into its SQL editor). If you ran an older German version of the schema, run `scripts/db/migrate-to-english.sql` instead. Bank data is not stored in the database yet.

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

`POST /api/accounts` emits one structured log per request to both the server console (the terminal running `npm run dev` locally) and Sentry: info on success and error on failure, including the known bank (or `unknown`), processing stage, HTTP status, duration in milliseconds, result (`done` or `tan_required`), selected TAN method ID and FinTS return codes. Failure logs add the error type and kind, the FinTS step that failed (`fints_stage`) and standard descriptions for the codes. These logs omit PINs, login names, TANs, balances, transactions, bank texts and upstream error text. In Sentry Logs, filter by `http.route:/api/accounts` and the message `Bank account fetch failed` to investigate failures.

For readable production stack traces, set a build-time `SENTRY_AUTH_TOKEN` for **demicampo** with source-map upload permissions. Keep it out of `NEXT_PUBLIC_*` variables and Git. `next build` uploads source maps and identifies the release from the Git commit (or `SENTRY_RELEASE` when supplied). Vercel's public environment identifies preview and production events; other hosts use `NODE_ENV`.

After deployment, verify a new error in Sentry before relying on production monitoring. Local verification does not prove that the deployed environment has its DSN and upload token configured.

## Security notes

- **Bank PINs are never stored.** They are entered per request, sent to the bank via FinTS and discarded.
- Keep all secrets in Vercel environment variables, not in the repo.
- While a TAN or app approval is pending, the browser tab keeps the PIN in memory and sends it with each step, because every TAN message must be signed with it. The server clears it from the FinTS client after every request.
- Fimo never retries a bank login automatically. After two failed logins in a row for a bank, it refuses further attempts for 30 minutes (per server instance) so that the PIN does not get locked.
- Errors may be sent to Sentry. Check that no sensitive data is included before enabling it in production.

## Project structure

```
scripts/db/        SQL schema and migration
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
2. Phase 2: matching transactions to invoices, scheduled transfers, balance trigger
3. Phase 3: Hotmail import, notifications, photo capture, Amazon invoice emails
