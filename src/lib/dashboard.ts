import { sql } from "./db";

export type MonthSpend = { month: string; label: string; spendCents: number; incomeCents: number };
export type CategorySpend = { category: string; spendCents: number; count: number };

// Spending = outgoing bank transactions (negative amounts), last six calendar months including the current one.
export async function monthlySpending(): Promise<MonthSpend[]> {
  const rows = await sql`
    SELECT to_char(m, 'YYYY-MM') AS month,
      COALESCE(SUM(-t.amount_cents) FILTER (WHERE t.amount_cents < 0), 0) AS spend,
      COALESCE(SUM(t.amount_cents) FILTER (WHERE t.amount_cents > 0), 0) AS income
    FROM generate_series(date_trunc('month', now()) - interval '5 months', date_trunc('month', now()), interval '1 month') AS m
    LEFT JOIN bank_transactions t ON date_trunc('month', t.booked_on) = m
    GROUP BY m ORDER BY m`;
  return rows.map((r) => ({
    month: r.month,
    label: new Date(`${r.month}-15T12:00:00Z`).toLocaleDateString("en-GB", { month: "short" }),
    spendCents: Number(r.spend), incomeCents: Number(r.income),
  }));
}

export async function spendingByCategory(days = 30): Promise<CategorySpend[]> {
  const rows = await sql`SELECT category, SUM(-amount_cents) AS spend, COUNT(*) AS n FROM bank_transactions
    WHERE amount_cents < 0 AND booked_on >= current_date - ${days}::int GROUP BY category ORDER BY spend DESC`;
  return rows.map((r) => ({ category: r.category, spendCents: Number(r.spend), count: Number(r.n) }));
}

export async function transferStats() {
  const [r] = await sql`SELECT COUNT(*) FILTER (WHERE status = 'scheduled') AS scheduled,
      COUNT(*) FILTER (WHERE status = 'ready') AS ready,
      COALESCE(SUM(amount_cents) FILTER (WHERE status IN ('scheduled','ready')), 0) AS pending_cents
    FROM transfers`;
  return { scheduled: Number(r.scheduled), ready: Number(r.ready), pendingCents: Number(r.pending_cents) };
}
