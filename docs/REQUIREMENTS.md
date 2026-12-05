# fimo – Requirements (v0.3)

**fimo** (financial monitoring) is a private web app for collecting invoices, preparing payments and keeping an overview of bank accounts. Single user, personal use.

## 1. Tech
- Next.js (App Router), Node.js, TypeScript; deployed on Vercel
- Sentry (`@sentry/nextjs`) for error monitoring
- Sanity CMS for the imprint and terms (AGB) pages
- Neon (Postgres, EU region) via `@neondatabase/serverless`; idempotent schema in `scripts/db/schema.sql`
- Claude API (`claude-sonnet-5-5`) for reading invoices; Microsoft Graph for the mailbox; Web Push (VAPID) for notifications
- Daily Vercel Cron job (`vercel.json`)
- Responsive: mobile, iPad, desktop; installable as PWA
- Repo: https://github.com/andihalberkamp/fimo
- Language: everything in the codebase (code, comments, docs, UI) is English

## 2. Design
- Colors: white (main), mahogany brown `#4A1D14` (brand, navigation, buttons), copper `#A85A3C` (secondary accents), dark brown `#24120D` (text). Type: Inter for text, Fraunces (serif) for page titles and figures, IBM Plex Mono for dates and references. Layout "The Ledger": a masthead with numbered navigation and a round capture seal instead of a sidebar, ruled and numbered sections instead of cards, key figures as a ticker strip, ledger lines with dotted leaders, status as stamps, a floating dock on phones.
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
| F13 | Native app for iPhone, iPad and Mac in a separate repo (`fimo-ios`), using the versioned API `/api/v1` with per-device tokens | 4 |

## 4. Constraints and decisions
1. **TAN (PSD2):** transfers need user approval. F6/F7 create a *prepared transfer*; when its trigger fires, the user is notified and approves it in the banking app via a GiroCode (EPC QR). `lib-fints` has no transfer (HKCCS) support, so fimo never submits transfers itself. Fully automatic payment is not planned.
2. **Triggers (F7)** are evaluated whenever balances are fetched (manually, or by the daily Vercel Cron job) and on the morning of a scheduled date.
3. **Credentials (changed in v0.3, decided by the user on 2026-11-28):** bank PINs may be stored *on explicit opt-in per bank*, AES-256-GCM encrypted with `ENCRYPTION_KEY`, for read-only daily balance checks. A rejected login disables the stored PIN immediately; TAN requests are never answered automatically. Without opt-in, PINs are requested per fetch. App secrets live as "Sensitive" environment variables in Vercel (see `.env.example`).
4. **FinTS:** production use needs a FinTS product registration; verify availability at UniCredit and Postbank.
5. **N26:** no FinTS; CSV import only for now.
6. **Amazon:** no public API for private orders; handled via invoice emails (F8).
7. **Invoice extraction (F8, F10):** GiroCodes are decoded on the device; everything else is read by Claude (decided 2026-11-28) with structured outputs. Results are always shown for review (imports get the status "Review"), never paid unchecked. Mail content is treated as untrusted data.
8. **Imprint/terms:** texts are provided and legally reviewed by the user; may not be mandatory for purely private use.
9. **Privacy:** access only after login; EU hosting region. Secrets (PINs, mail refresh token) are encrypted at application level; other financial data relies on Neon's encryption at rest so it stays queryable for the dashboard.
10. **Native apps (F13, decided 2026-11-28):** separate repo and release cycle; the apps use only `/api/v1` (see `docs/API.md`), which changes additively within v1. Sign-in via `/app/connect` with authorization code + PKCE; device tokens are stored hashed and can be revoked in Settings. The apps never store bank PINs. Push notifications on the apps need APNs (Apple Developer account) and are not part of the first version.

## 5. Phases
1. Skeleton, design, dashboard, Sentry, Sanity footer, login, invoices
2. Bank adapters UniCredit/Postbank, matching, scheduled transfers, trigger
3. Email import, notifications, photo capture, Amazon emails

## 6. Status (2026-11-28)
- Phase 1 done: skeleton, modern responsive design (white/black/amber, sidebar, iPad rail, phone tab bar), PWA, login, invoices, dashboard, Sentry, Sanity footer.
- Phase 2 mostly done: FinTS via `lib-fints` for Postbank and UniCredit (TAN and app approval, bank messages in the UI), balance snapshots and categorized transactions, scheduled transfers with date and balance triggers, optional encrypted PIN storage with a daily check. **Open:** F5 matching of bank transactions to invoices.
- Phase 3 done: Hotmail/Outlook.com import (Microsoft Graph) including Amazon order mails, web push and email notifications, photo capture with GiroCode detection and Claude extraction.
- Not yet verified end to end: real bank fetch with PIN, mailbox connection, Claude extraction, push on devices. Postbank accepts the product ID; UniCredit still rejects it with 9078 (registration not yet adopted).

## 7. Open
- Microsoft app registration (`MS_CLIENT_ID`, `MS_CLIENT_SECRET`), `ANTHROPIC_API_KEY`, VAPID keys, `ENCRYPTION_KEY`, `CRON_SECRET` in Vercel
- F5: match bank transactions to open invoices (amount, IBAN, reference) and mark them paid automatically
- UniCredit FinTS access once the product registration is adopted
