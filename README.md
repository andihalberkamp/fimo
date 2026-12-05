# Fimo

<p align="center"><img src="public/logo.svg" alt="fimo" height="72"></p>

**fimo** (financial monitoring) is a private web app for collecting invoices, scheduling payments and keeping an overview of your bank accounts. It is built for a single user and works as an installable app on phone, iPad and desktop.

> **Status: feature-complete for v0.3, not yet verified end to end.** Every part builds and has automated checks, but none has run against your real bank, mailbox or Claude account yet. See [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) for scope and decisions.

## Features

| Area | Status |
|------|--------|
| Google and password login (single user) | Implemented; live Google verification pending |
| Modern responsive design, PWA (installable, push) | Implemented |
| Dashboard: balance, open/due/overdue invoices, spending per month and category, transfers, activity | Implemented |
| Invoices: list, filters, review of imports, stored documents, mark paid | Implemented |
| Photo capture: camera or upload, GiroCode on device, Claude for everything else | Implemented; needs `ANTHROPIC_API_KEY` |
| Hotmail/Outlook.com import of invoice PDFs and Amazon order mails, daily and on demand | Implemented; needs a Microsoft app registration |
| Notifications (web push, email to yourself, in-app log) for new invoices, ready transfers, bank checks | Implemented; needs VAPID keys |
| Scheduled transfers: on a date or when a balance reaches X | Implemented; you approve each transfer in your banking app |
| Read-only bank access via FinTS (Postbank, UniCredit), with TAN and app approval | Implemented; Postbank accepts the product ID anonymously, UniCredit still returns 9078 |
| Optional encrypted PIN storage for daily automatic balance checks | Implemented, opt-in per bank |
| Imprint and terms pages from Sanity, footer on every page | Implemented |
| Sentry error monitoring | SDK configured; live verification pending |
| Amazon | Via order and invoice emails only; Amazon has no public API for private orders |

**fimo never sends money on its own.** PSD2 requires your approval for every transfer, and `lib-fints` has no transfer support. When a transfer's date arrives or your balance reaches its threshold, fimo marks it *ready*, notifies you and shows a GiroCode. You scan it in your banking app and approve it there.

## Tech stack

Next.js 15 (App Router) on Node.js, TypeScript, Neon (Postgres), Sanity, Sentry, [`lib-fints`](https://github.com/robocode13/lib-fints), Claude API (`@anthropic-ai/sdk`), Microsoft Graph, Web Push, deployed on Vercel.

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
| `ENCRYPTION_KEY` | 32 random bytes, base64 (`openssl rand -base64 32`); encrypts stored PINs and the mail refresh token |
| `ANTHROPIC_API_KEY` | Claude API key for reading invoices (photo, PDF, email) |
| `ANTHROPIC_MODEL` | Optional model override; default `claude-sonnet-5-5` |
| `MS_CLIENT_ID`, `MS_CLIENT_SECRET` | Microsoft app registration for the mailbox |
| `MS_TENANT` | Optional; default `consumers` (Hotmail/Outlook.com accounts) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web push keys (`npx web-push generate-vapid-keys`) and a `mailto:` contact |
| `NOTIFY_EMAIL` | Optional recipient for notification emails; default is the connected mailbox. Set `NOTIFY_BY_EMAIL=false` to turn email off |
| `CRON_SECRET` | Random secret; Vercel sends it to the daily job |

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

### Invoices: photo, PDF and mailbox

**Capture** (camera button) takes a photo or a PDF/image upload. Photos are downsized in the browser and scanned for a GiroCode (EPC QR) on the device. Without one, the file goes to Claude, which returns sender, amount, IBAN, reference, invoice and due dates and a category. You always see the result in a form and save it yourself.

**Mailbox import** searches your Hotmail/Outlook.com inbox every morning, or on demand under Settings → *Search now*. It looks for mails with invoice words and attachments, plus Amazon order mails, which are read from their text. Imported invoices are marked **Review** and don't count as open until you confirm them. Each mail attachment is read once: invoices are deduplicated by message and attachment ID, and non-invoices are remembered in `mail_seen`. One run reads at most 20 documents and stops after a time budget; the rest follows next time. With the default `claude-sonnet-5-5`, one invoice costs roughly 1–2.5 cents (`claude-opus-5-5`: 2–5 cents). Set `ANTHROPIC_MODEL` to change the model.

Set up the mailbox once:

1. In the [Azure portal](https://portal.azure.com) → *App registrations* → *New registration*, choose **Personal Microsoft accounts only**.
2. Add the redirect URIs (platform *Web*): `http://localhost:3000/api/mail/callback` and `https://demicampo.de/api/mail/callback`.
3. Under *Certificates & secrets*, create a client secret. Under *API permissions*, add the delegated Microsoft Graph permissions `offline_access`, `User.Read`, `Mail.Read` and `Mail.Send`.
4. Set `MS_CLIENT_ID` and `MS_CLIENT_SECRET`, then use **Settings → Connect mailbox**.

`Mail.Send` is only used to send notification emails to yourself. The refresh token is stored encrypted with `ENCRYPTION_KEY`.

### Transfers and triggers

Schedule a transfer from an invoice (*Schedule transfer*) or under **Transfers → New transfer**, with one of two triggers:

- **On a date**: on that morning the transfer becomes ready.
- **When the balance reaches X**: checked whenever balances are fetched, either manually on Accounts or by the daily job if you stored the PIN. The threshold must be at least the transfer amount.

A ready transfer sends a notification and shows a GiroCode on its page. Scan it in the Postbank or UniCredit app, approve the payment there, then tap **I have paid it**, which also marks the linked invoice as paid.

### Automatic balance checks (stored PIN, opt-in)

On **Accounts**, tick *Save PIN encrypted* before fetching. After a successful fetch, the PIN is stored AES-256-GCM encrypted together with the chosen TAN method. The daily job then reads balances and transactions without you. Safety rules:

- exactly one attempt per bank and day, with no retries;
- if the bank rejects the login, the stored PIN is **disabled immediately** and you are notified, so repeated runs can never lock it;
- TAN or app-approval requests are never answered automatically: the job stops and asks you to fetch once by hand (banks usually require this every 90 days);
- delete stored PINs any time under **Settings → Stored bank PINs**.

Anyone with both the database and `ENCRYPTION_KEY` could decrypt the PIN and read your accounts (not pay: transfers need your approval). Keep the key only in Vercel, marked Sensitive.

### Notifications

Under **Settings → Notifications**, enable push per device. On iPhone and iPad, first add fimo to the home screen (Share → *Add to Home Screen*) and open it from there. Generate keys once with `npx web-push generate-vapid-keys`. If a mailbox is connected, fimo also emails you. Every notification also appears on the dashboard.

### Daily job

`vercel.json` schedules `GET /api/cron/daily` at 05:00 UTC. It checks balances with stored PINs, fires transfer triggers and searches the mailbox. Vercel authenticates it with `CRON_SECRET`; without the secret the job refuses to run. Its summary is logged as `Daily job finished` in Sentry Logs. Vercel Hobby runs cron jobs once a day, which is all this needs.

### Google sign-in

Create an OAuth client of type **Web application** in [Google Cloud Console](https://console.cloud.google.com/apis/credentials), configure its consent screen, and add your Google account as a test user if the app is in testing mode. Register these authorized redirect URIs:

- `http://localhost:3000/api/auth/callback/google`
- `https://demicampo.de/api/auth/callback/google`

These URLs follow the [NextAuth Google provider setup](https://next-auth.js.org/providers/google). Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_ALLOWED_EMAIL`, `SESSION_SECRET` and `NEXTAUTH_URL` locally and in Vercel, then restart/redeploy. Google sign-in stays disabled until its credentials, allowed email and session secret are present. Other Google accounts and unverified emails are rejected.

Use `NEXTAUTH_URL=https://demicampo.de` in production and `http://localhost:3000` locally. Redirect URIs must be registered in addition to JavaScript origins.

Both sign-in methods use encrypted, HTTP-only sessions lasting seven days, with secure cookies over HTTPS. No Google access or refresh tokens are stored. Existing password sessions are invalidated by this change; sign in again. Use **Sign out** in the sidebar to clear your session. Rotate `SESSION_SECRET` to invalidate all sessions immediately, including after changing the allowed email or password.

Run `npm test` for the automated checks (authentication, FinTS flow, encryption, GiroCode, triggers, mail classification, extraction, automatic checks) and `npx tsc --noEmit` for type checking. A full Google sign-in must also be checked with real OAuth credentials and the registered callback URL.

### Native apps (iPhone, iPad, Mac)

The SwiftUI app lives in its own repo, [fimo-ios](https://github.com/andihalberkamp/fimo-ios), and talks to this server only through the versioned API `/api/v1` ([docs/API.md](docs/API.md)). The two are deployed independently. In the app, enter this server's address (e.g. `https://demicampo.de`) and sign in. A browser sheet opens `/app/connect`, where you confirm with your normal web sign-in. The app then receives its own device token, and **Settings → Connected apps** shows and disconnects devices. Run `npm run db:setup` once to create the token tables.

### Database

Create a Neon project (region: EU, e.g. Frankfurt) and run `npm run db:setup`, or paste `scripts/db/schema.sql` into its SQL editor. The schema is idempotent: run it again after every update, because it only adds what is missing. If you ran an older German version of the schema, run `scripts/db/migrate-to-english.sql` first. Pages show "The database schema is outdated" until it has run.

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

Import the repository in Vercel and add the variables above. Mark them as **Sensitive**. Never commit `.env*` files (they are in `.gitignore`). Enable **Fluid Compute**: it allows the 300-second limit used by the daily job and mail sync, and it keeps pending TAN steps on the same instance more often.

### Sentry

The browser, Node.js server and edge middleware use `demicampo/fimo`. Set `NEXT_PUBLIC_SENTRY_DSN` in `.env.local` and in Vercel before building. Leave it empty to run without sending telemetry.

The SDK captures errors and samples all traces in development and 10% in production. Logs sent with `Sentry.logger` use the SDK's default log capture; console logging is not enabled. Session Replay samples 10% of sessions and all sessions with errors, with text and inputs masked and media blocked. Automatic collection of user identity, cookies, HTTP headers/bodies, URL query values, database values and local variables is disabled. Error messages and manually attached context still need to exclude financial data and credentials.

`POST /api/accounts` emits one structured log per request to both the server console (the terminal running `npm run dev` locally) and Sentry: info on success and error on failure, including the known bank (or `unknown`), processing stage, HTTP status, duration in milliseconds, result (`done` or `tan_required`), selected TAN method ID and FinTS return codes. Failure logs add the error type and kind, the FinTS step that failed (`fints_stage`) and standard descriptions for the codes. These logs omit PINs, login names, TANs, balances, transactions, bank texts and upstream error text. In Sentry Logs, filter by `http.route:/api/accounts` and the message `Bank account fetch failed` to investigate failures.

For readable production stack traces, set a build-time `SENTRY_AUTH_TOKEN` for **demicampo** with source-map upload permissions. Keep it out of `NEXT_PUBLIC_*` variables and Git. `next build` uploads source maps and identifies the release from the Git commit (or `SENTRY_RELEASE` when supplied). Vercel's public environment identifies preview and production events; other hosts use `NODE_ENV`.

After deployment, verify a new error in Sentry before relying on production monitoring. Local verification does not prove that the deployed environment has its DSN and upload token configured.

## Security notes

- **Bank PINs are not stored unless you opt in** per bank on the Accounts page. Stored PINs are AES-256-GCM encrypted, bound to their bank, used only for read-only checks and disabled after any rejected login. Without opt-in, PINs are entered per request and discarded.
- The mail refresh token is encrypted the same way. Mail and invoice content is treated as untrusted data: Claude only extracts fields, and every import waits for your review.
- fimo never executes transfers; you approve every payment in your banking app.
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
src/app/           Pages (dashboard, invoices, capture, transfers, accounts, settings, login, legal) and API routes
src/app/api/cron/  Daily job
src/components/    UI components (app shell, charts, forms, capture)
src/lib/           Database, auth, crypto, invoices, transfers, extraction, notifications, Sanity
src/lib/banks/     BankAdapter interface and FinTS implementation
src/lib/mail/      Microsoft Graph client and invoice import
public/            Logo, app icons, web manifest, service worker
```

## Roadmap

1. Phase 1: skeleton, login, invoices, dashboard, Sentry, Sanity (done)
2. Phase 2: bank adapters, scheduled transfers, balance trigger (done); automatic matching of bank transactions to invoices (open)
3. Phase 3: Hotmail import, notifications, photo capture, Amazon emails (done)
4. Next: verify end to end with real accounts, transaction-to-invoice matching, more banks
