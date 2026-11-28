# fimo – Requirements (v0.2)

**fimo** (financial monitoring) is a private web app for collecting invoices, preparing payments and keeping an overview of bank accounts. Single user, personal use.

## 1. Tech
- Next.js (App Router), Node.js, TypeScript; deployed on Vercel
- Sentry (`@sentry/nextjs`) for error monitoring
- Sanity CMS for the imprint and terms (AGB) pages
- Neon (Postgres) via `@neondatabase/serverless`; schema in `scripts/db/schema.sql`
- Responsive: mobile, iPad, desktop; installable as PWA
- Repo: https://github.com/andihalberkamp/fimo
- Language: everything in the codebase (code, comments, docs, UI) is English

## 2. Design
- Colors: white (main), black (text, navigation), amber `#FFB000` (accents, buttons)
- Modern, calm, lots of whitespace, touch targets of at least 44 px
- Logo: `public/logo.svg`

## 3. Functional requirements
| ID | Requirement | Phase |
|----|-------------|-------|
| F1 | Login (single user), protected session | 1 |
| F2 | Manage invoices: list, status (open/paid), due date, amount, IBAN, reference | 1 |
| F3 | Dashboard: open total, soon-due invoices, balances, spending per month/category | 1 |
| F4 | Bank link via pluggable adapters (`BankAdapter`); UniCredit and Postbank via FinTS first, more banks later | 2 |
| F5 | Fetch transactions and match them to invoices | 2 |
| F6 | Scheduled transfer: prepare a transfer with an execution date | 2 |
| F7 | Rule-based trigger: when balance >= X, prepare a transfer | 2 |
| F8 | Search Hotmail/Outlook.com (Microsoft Graph, OAuth) and import invoice attachments automatically | 3 |
| F9 | Notification on newly imported invoice (email and web push) | 3 |
| F10 | Photo capture: invoice or QR code via phone camera, data extracted automatically | 3 |
| F11 | Amazon: import invoices from Amazon emails (see constraints) | 3 |
| F12 | Footer with Imprint and Terms, content from Sanity | 1 |

## 4. Constraints and decisions
1. **TAN (PSD2):** transfers normally need user approval. F6/F7 only create a *prepared transfer* that the user confirms via TAN/app. Fully automatic payment is not planned for private accounts.
2. **Triggers (F7)** run as a scheduled job (Vercel Cron), check the balance and notify the user.
3. **Credentials:** bank PINs are never stored; they are requested per fetch/approval. App secrets live as "Sensitive" environment variables in Vercel (see `.env.example`).
4. **FinTS:** production use needs a FinTS product registration; verify availability at UniCredit and Postbank.
5. **N26:** no FinTS; CSV import only for now.
6. **Amazon:** no public API for private orders; handled via invoice emails (F8).
7. **Invoice extraction (F8, F10):** AI-based reading of PDFs/photos; always show results for review, never pay unchecked.
8. **Imprint/terms:** texts are provided and legally reviewed by the user; may not be mandatory for purely private use.
9. **Privacy:** store financial data encrypted, access only after login, EU hosting region.

## 5. Phases
1. Skeleton, design, dashboard, Sentry, Sanity footer, login, invoices
2. Bank adapters UniCredit/Postbank, matching, scheduled transfers, trigger
3. Email import, notifications, photo capture, Amazon emails

## 6. Status
- Phase 1 done (untested)
- Phase 2 started: Neon DB, invoice create/mark paid, dashboard stats, `BankAdapter` interface, read-only FinTS via `lib-fints` (`/accounts`: synchronization with TAN method selection, balance from last statement and transactions of the last 30 days per account, TAN entry and decoupled app approval, bank messages shown in the UI). Postbank accepts the product ID; UniCredit still rejects it with 9078 (registration not yet adopted). Not yet verified end to end with a PIN.

## 7. Open
- Microsoft Azure app for Graph, Sanity project ID, Sentry DSN, FinTS URLs/BLZ/product ID
