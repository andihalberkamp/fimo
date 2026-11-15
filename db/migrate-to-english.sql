-- Only needed if you already ran the old German schema.
ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_status_check;
UPDATE invoices SET status = CASE status WHEN 'offen' THEN 'open' WHEN 'bezahlt' THEN 'paid' ELSE status END;
ALTER TABLE invoices ALTER COLUMN status SET DEFAULT 'open';
ALTER TABLE invoices ADD CONSTRAINT invoices_status_check CHECK (status IN ('open','paid'));

ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_status_check;
UPDATE payments SET status = CASE status WHEN 'vorbereitet' THEN 'prepared' WHEN 'freigegeben' THEN 'approved' WHEN 'fehlgeschlagen' THEN 'failed' ELSE status END;
ALTER TABLE payments ALTER COLUMN status SET DEFAULT 'prepared';
ALTER TABLE payments ADD CONSTRAINT payments_status_check CHECK (status IN ('prepared','approved','failed'));
