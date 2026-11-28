import { sql } from "./db";

export type InvoiceSource = "manual" | "photo" | "email" | "amazon";

export type Invoice = {
  id: string;
  sender: string;
  amountCents: number;
  iban: string | null;
  bic: string | null;
  reference: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  due: string | null;
  status: "open" | "paid";
  needsReview: boolean;
  source: InvoiceSource;
  category: string | null;
  createdAt: string;
  hasFile: boolean;
};

export type NewInvoice = {
  sender: string; amountCents: number; iban?: string | null; bic?: string | null; reference?: string | null;
  invoiceNumber?: string | null; invoiceDate?: string | null; due?: string | null; category?: string | null;
  source: InvoiceSource; needsReview: boolean; status?: "open" | "paid"; externalId?: string | null;
};

const map = (r: Record<string, any>): Invoice => ({
  id: r.id, sender: r.sender, amountCents: Number(r.amount_cents), iban: r.iban, bic: r.bic, reference: r.reference,
  invoiceNumber: r.invoice_number, invoiceDate: r.invoice_date, due: r.due, status: r.status, needsReview: r.needs_review,
  source: r.source, category: r.category, createdAt: new Date(r.created_at).toISOString(), hasFile: Boolean(r.has_file),
});

const columns = sql`i.id, i.sender, i.amount_cents, i.iban, i.bic, i.reference, i.invoice_number,
  to_char(i.invoice_date,'YYYY-MM-DD') AS invoice_date, to_char(i.due,'YYYY-MM-DD') AS due, i.status, i.needs_review,
  i.source, i.category, i.created_at, EXISTS (SELECT 1 FROM invoice_files f WHERE f.invoice_id = i.id) AS has_file`;

export async function getInvoices(filter: "all" | "open" | "review" | "paid" = "all"): Promise<Invoice[]> {
  const rows = await sql`SELECT ${columns} FROM invoices i
    WHERE (${filter} = 'all') OR (${filter} = 'review' AND i.needs_review)
       OR (${filter} = 'open' AND i.status = 'open' AND NOT i.needs_review) OR (${filter} = 'paid' AND i.status = 'paid')
    ORDER BY i.needs_review DESC, (i.status = 'paid'), i.due NULLS LAST, i.created_at DESC`;
  return rows.map(map);
}

export async function getInvoice(id: string): Promise<Invoice | null> {
  const [r] = await sql`SELECT ${columns} FROM invoices i WHERE i.id = ${id}`;
  return r ? map(r) : null;
}

// Returns the new ID, or null when an import with the same external ID already exists.
export async function createInvoice(n: NewInvoice): Promise<string | null> {
  const [r] = await sql`INSERT INTO invoices (sender, amount_cents, iban, bic, reference, invoice_number, invoice_date, due,
      category, source, needs_review, status, paid_at, external_id)
    VALUES (${n.sender}, ${n.amountCents}, ${n.iban ?? null}, ${n.bic ?? null}, ${n.reference ?? null}, ${n.invoiceNumber ?? null},
      ${n.invoiceDate ?? null}, ${n.due ?? null}, ${n.category ?? null}, ${n.source}, ${n.needsReview}, ${n.status ?? "open"},
      ${n.status === "paid" ? new Date().toISOString() : null}, ${n.externalId ?? null})
    ON CONFLICT (external_id) WHERE external_id IS NOT NULL DO NOTHING
    RETURNING id`;
  return r?.id ?? null;
}

export async function updateInvoice(id: string, n: Omit<NewInvoice, "source" | "needsReview" | "externalId">) {
  await sql`UPDATE invoices SET sender = ${n.sender}, amount_cents = ${n.amountCents}, iban = ${n.iban ?? null}, bic = ${n.bic ?? null},
      reference = ${n.reference ?? null}, invoice_number = ${n.invoiceNumber ?? null}, invoice_date = ${n.invoiceDate ?? null},
      due = ${n.due ?? null}, category = ${n.category ?? null}, needs_review = false
    WHERE id = ${id}`;
}

export async function setPaid(id: string, paid: boolean) {
  await sql`UPDATE invoices SET status = ${paid ? "paid" : "open"}, paid_at = ${paid ? new Date().toISOString() : null},
    needs_review = false WHERE id = ${id}`;
}

export async function deleteInvoice(id: string) {
  await sql`DELETE FROM invoices WHERE id = ${id}`;
}

export async function attachFile(invoiceId: string, filename: string, mimeType: string, data: Buffer) {
  await sql`INSERT INTO invoice_files (invoice_id, filename, mime_type, data)
            VALUES (${invoiceId}, ${filename.slice(0, 200)}, ${mimeType}, decode(${data.toString("hex")}, 'hex'))`;
}

export async function getFile(invoiceId: string) {
  const [r] = await sql`SELECT filename, mime_type, encode(data, 'base64') AS data FROM invoice_files
                        WHERE invoice_id = ${invoiceId} ORDER BY created_at LIMIT 1`;
  return r ? { filename: r.filename as string, mimeType: r.mime_type as string, data: Buffer.from(r.data, "base64") } : null;
}

export async function getStats() {
  const [s] = await sql`SELECT
    COALESCE(SUM(amount_cents) FILTER (WHERE status='open' AND NOT needs_review),0) AS open_cents,
    COUNT(*) FILTER (WHERE status='open' AND NOT needs_review) AS open_count,
    COUNT(*) FILTER (WHERE status='open' AND NOT needs_review AND due BETWEEN current_date AND current_date + 7) AS due_soon,
    COALESCE(SUM(amount_cents) FILTER (WHERE status='open' AND NOT needs_review AND due BETWEEN current_date AND current_date + 7),0) AS due_soon_cents,
    COUNT(*) FILTER (WHERE status='open' AND NOT needs_review AND due < current_date) AS overdue,
    COUNT(*) FILTER (WHERE needs_review) AS review,
    COALESCE(SUM(amount_cents) FILTER (WHERE status='paid' AND date_trunc('month',COALESCE(paid_at,created_at))=date_trunc('month',now())),0) AS paid_cents
    FROM invoices`;
  return {
    openCents: Number(s.open_cents), openCount: Number(s.open_count), dueSoon: Number(s.due_soon),
    dueSoonCents: Number(s.due_soon_cents), overdue: Number(s.overdue), review: Number(s.review), paidCents: Number(s.paid_cents),
  };
}

export async function upcomingInvoices(limit = 5): Promise<Invoice[]> {
  const rows = await sql`SELECT ${columns} FROM invoices i WHERE i.status = 'open' AND NOT i.needs_review
                         ORDER BY i.due NULLS LAST LIMIT ${limit}`;
  return rows.map(map);
}
