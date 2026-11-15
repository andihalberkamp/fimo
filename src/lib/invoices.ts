import { sql } from "./db";

export type Invoice = {
  id: string; sender: string; amount: number; due: string | null; status: "open" | "paid";
};

export async function getInvoices(): Promise<Invoice[]> {
  const rows = await sql`SELECT id, sender, amount_cents, to_char(due,'YYYY-MM-DD') AS due, status
                         FROM invoices ORDER BY status DESC, due NULLS LAST`;
  return rows.map((r) => ({ id: r.id, sender: r.sender, amount: r.amount_cents / 100, due: r.due, status: r.status }));
}

export async function getStats() {
  const [s] = await sql`SELECT
    COALESCE(SUM(amount_cents) FILTER (WHERE status='open'),0) AS open_cents,
    COUNT(*) FILTER (WHERE status='open' AND due <= current_date + 7) AS due_soon,
    COALESCE(SUM(amount_cents) FILTER (WHERE status='paid' AND date_trunc('month',created_at)=date_trunc('month',now())),0) AS paid_cents
    FROM invoices`;
  return { open: Number(s.open_cents) / 100, dueSoon: Number(s.due_soon), paid: Number(s.paid_cents) / 100 };
}
