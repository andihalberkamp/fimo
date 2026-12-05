-- fimo schema. Safe to run repeatedly: npm run db:setup (or paste into the Neon SQL editor).

CREATE TABLE IF NOT EXISTS invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender text NOT NULL,
  amount_cents integer NOT NULL,
  iban text,
  reference text,
  due date,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','paid')),
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Origin, review state and extraction metadata (v0.3)
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual';
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS needs_review boolean NOT NULL DEFAULT false;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS category text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS bic text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS invoice_number text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS invoice_date date;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS paid_at timestamptz;
-- Deduplicates imports: provider message ID plus attachment ID
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS external_id text;
CREATE UNIQUE INDEX IF NOT EXISTS invoices_external_id ON invoices (external_id) WHERE external_id IS NOT NULL;

-- Original documents (PDF or photo), kept with the invoice for review
CREATE TABLE IF NOT EXISTS invoice_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  filename text NOT NULL,
  mime_type text NOT NULL,
  data bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Legacy table from v0.1; superseded by transfers
CREATE TABLE IF NOT EXISTS payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid REFERENCES invoices(id) ON DELETE SET NULL,
  bank text NOT NULL,
  execution_date date,
  status text NOT NULL DEFAULT 'prepared' CHECK (status IN ('prepared','approved','failed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Prepared transfers with a date or balance trigger. fimo never executes them on its own:
-- when the trigger fires, the transfer becomes 'ready' and the user approves it in the banking app.
CREATE TABLE IF NOT EXISTS transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid REFERENCES invoices(id) ON DELETE SET NULL,
  bank text NOT NULL,
  from_iban text,
  recipient_name text NOT NULL,
  recipient_iban text NOT NULL,
  recipient_bic text,
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  reference text NOT NULL DEFAULT '',
  trigger_type text NOT NULL CHECK (trigger_type IN ('date','balance')),
  execute_on date,
  balance_threshold_cents integer,
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','ready','done','cancelled')),
  triggered_at timestamptz,
  triggered_balance_cents integer,
  done_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (trigger_type <> 'date' OR execute_on IS NOT NULL),
  CHECK (trigger_type <> 'balance' OR balance_threshold_cents IS NOT NULL)
);

-- Opt-in stored bank PINs for automatic balance checks, AES-256-GCM encrypted with ENCRYPTION_KEY.
CREATE TABLE IF NOT EXISTS bank_credentials (
  bank text PRIMARY KEY,
  pin_encrypted text NOT NULL,
  tan_method_id integer,
  tan_media text,
  enabled boolean NOT NULL DEFAULT true,
  disabled_reason text,
  last_check_at timestamptz,
  last_check_status text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS balance_snapshots (
  id bigserial PRIMARY KEY,
  bank text NOT NULL,
  iban text NOT NULL,
  label text,
  currency text NOT NULL DEFAULT 'EUR',
  balance_cents bigint NOT NULL,
  taken_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS balance_snapshots_latest ON balance_snapshots (bank, iban, taken_at DESC);

CREATE TABLE IF NOT EXISTS bank_transactions (
  id bigserial PRIMARY KEY,
  bank text NOT NULL,
  iban text NOT NULL,
  booked_on date NOT NULL,
  amount_cents bigint NOT NULL,
  counterparty text NOT NULL DEFAULT '',
  reference text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'Other',
  fingerprint text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS bank_transactions_booked ON bank_transactions (booked_on);

-- Connected mailbox (Microsoft personal account) with an encrypted refresh token
CREATE TABLE IF NOT EXISTS mail_accounts (
  provider text PRIMARY KEY,
  email text NOT NULL,
  refresh_token_encrypted text NOT NULL,
  last_sync_at timestamptz,
  last_sync_status text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Mail items that were checked and are not invoices, so they are not read again
CREATE TABLE IF NOT EXISTS mail_seen (
  external_id text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint text PRIMARY KEY,
  p256dh text NOT NULL,
  auth text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notifications (
  id bigserial PRIMARY KEY,
  kind text NOT NULL,
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  url text NOT NULL DEFAULT '/',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Device tokens of the native fimo apps (only SHA-256 hashes are stored)
CREATE TABLE IF NOT EXISTS api_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

-- One-time sign-in codes for the apps, exchanged once with a PKCE verifier within five minutes
CREATE TABLE IF NOT EXISTS api_auth_codes (
  code_hash text PRIMARY KEY,
  code_challenge text NOT NULL,
  device_name text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
