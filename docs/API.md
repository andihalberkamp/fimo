# fimo API v1

`/api/v1` is the stable JSON API for the native fimo apps (iOS, iPadOS, macOS, repo `fimo-ios`).
The web app and the apps are deployed independently. Within v1, changes are additive only: new
endpoints and new response fields are allowed; removing or renaming fields needs `/api/v2`.
`GET /api/v1/me` returns `apiVersion`, so an app can detect an incompatible server.

## Conventions

- JSON request and response bodies, camelCase keys. Uploads are `multipart/form-data`.
- Money is integer cents (`amountCents`), dates are `YYYY-MM-DD`, timestamps are ISO 8601 UTC.
- Errors: HTTP status plus `{ "error": "message for the user" }`. `401` means the token is missing or revoked: sign in again.
- Every request except the token exchange sends `Authorization: Bearer fimo_…`.
- Responses are `Cache-Control: no-store`.

## Sign-in (authorization code with PKCE)

1. The app creates a random `codeVerifier` (43–128 characters) and `challenge = base64url(sha256(codeVerifier))`, plus a random `state` (16–128 characters, `[A-Za-z0-9_-]`).
2. It opens `https://<server>/app/connect?challenge=…&state=…&device=<device name>` in `ASWebAuthenticationSession` with callback scheme `fimo`. If needed the user signs in to the web app first (Google or password).
3. After **Connect**, the server redirects to `fimo://auth?code=…&state=…`, or to `fimo://auth?error=access_denied&state=…` after **Cancel**. The app checks `state`.
4. `POST /api/v1/auth/token` with `{ "code": "…", "codeVerifier": "…" }` returns `{ "token", "deviceId", "deviceName" }`. Codes are valid for five minutes and only once.
5. The app stores the token in the Keychain. `DELETE /api/v1/auth/token` signs the device out. The web app's **Settings → Connected apps** lists devices and can disconnect them.

Only SHA-256 hashes of codes and tokens are stored on the server.

## Endpoints

| Method and path | Body | Response |
|---|---|---|
| `GET /me` | | `{ apiVersion, device, features: { extraction, mailbox, pinStorage, localBankData }, banks }` |
| `GET /dashboard` | | `{ stats, balances, months, categories, transfers, upcoming, notifications }` |
| `GET /invoices?filter=all\|open\|review\|paid` | | `{ invoices: Invoice[] }` |
| `POST /invoices` | multipart: invoice fields, optional `file`, `source=photo\|manual` | `201 { id }` |
| `GET /invoices/{id}` | | `{ invoice }` |
| `PUT /invoices/{id}` | invoice fields (JSON) | `{ invoice }`; also confirms an imported invoice |
| `PATCH /invoices/{id}` | `{ paid: boolean }` | `{ invoice }` |
| `DELETE /invoices/{id}` | | `{ ok }` |
| `GET /invoices/{id}/file` | | the stored PDF or image |
| `POST /extract` | multipart `file` (PDF, JPEG, PNG, WebP, max 4 MB) | `ExtractedInvoice`; nothing is saved |
| `GET /transfers` | | `{ transfers: Transfer[] }` |
| `POST /transfers` | transfer fields (JSON) | `201 { transfer }` |
| `GET /transfers/{id}` | | `{ transfer }` including `giroCode` (EPC QR payload) |
| `PATCH /transfers/{id}` | `{ status: "done"\|"cancelled"\|"scheduled" }` | `{ transfer }` |
| `GET /accounts` | | `{ balances, credentials }` |
| `POST /accounts/fetch` | see below | `FetchResult`, same as the web route `/api/accounts` |
| `GET /notifications?limit=30` | | `{ notifications }` |
| `POST /mail/sync` | | import result |

**Invoice fields:** `sender`, `amountCents` (or `amount` as text in multipart), `iban`, `bic`, `reference`, `invoiceNumber`, `invoiceDate`, `due`, `category` (one of the categories in `src/lib/categories.ts`).

**Transfer fields:** `bank` (`postbank`\|`unicredit`), `fromIban`, `recipientName`, `recipientIban`, `recipientBic`, `amountCents`, `reference`, `triggerType` (`date`\|`balance`), `executeOn` (for `date`), `balanceThresholdCents` (for `balance`, at least `amountCents`), `invoiceId`.

**Bank fetch:** `{ bank, pin, tanMethodId?, tanMedia?, savePin? }` starts a fetch, and `{ bank, pin, sessionId, tan? }` continues a TAN step (omit `tan` for app approval and poll after `pollAfterSeconds`). The response has `status: "done"` with `accounts`, or `status: "tan_required"` with the challenge. Diagnostics (`bankAnswers`, `tanMethods`, …) are included in both cases and in errors. Rules:
- The PIN is sent with each call and never stored, unless `savePin: true` and the server has `ENCRYPTION_KEY`.
- Apps must keep the PIN in memory only while a TAN step is pending.
- `store: false` saves nothing on the server: no balances, no transactions, no PIN (`savePin` is ignored). Scheduled balance triggers of that bank are checked once against the fetched balances; a transfer that fires keeps no balance and its notification quotes only the threshold. `persisted.stored` is `false`. The iPhone and iPad apps send it and keep the data on the device; servers that support it report `features.localBankData: true`.
- Each transaction in `accounts` carries `category`, the spending category the server would store.
- Apps must never retry a failed login automatically. The server blocks a bank for 30 minutes after two rejected logins (`429`).
