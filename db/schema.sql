-- Run in the Neon SQL editor.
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

-- Prepared transfers (approved by the user via TAN)
CREATE TABLE IF NOT EXISTS payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid REFERENCES invoices(id) ON DELETE SET NULL,
  bank text NOT NULL,
  execution_date date,
  status text NOT NULL DEFAULT 'prepared' CHECK (status IN ('prepared','approved','failed')),
  created_at timestamptz NOT NULL DEFAULT now()
);
