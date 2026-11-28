import Link from "next/link";
import { CategoryChart, MonthlySpendChart } from "@/components/Charts";
import { latestBalances } from "@/lib/bankData";
import { monthlySpending, spendingByCategory, transferStats } from "@/lib/dashboard";
import { getStats, upcomingInvoices } from "@/lib/invoices";
import { eurCents, formatDate } from "@/lib/money";
import { recentNotifications } from "@/lib/notify";
import { safeLoad } from "@/lib/safe";

export const dynamic = "force-dynamic";

const empty = {
  stats: { openCents: 0, openCount: 0, dueSoon: 0, dueSoonCents: 0, overdue: 0, review: 0, paidCents: 0 },
  balances: [] as Awaited<ReturnType<typeof latestBalances>>,
  months: [] as Awaited<ReturnType<typeof monthlySpending>>,
  categories: [] as Awaited<ReturnType<typeof spendingByCategory>>,
  transfers: { scheduled: 0, ready: 0, pendingCents: 0 },
  upcoming: [] as Awaited<ReturnType<typeof upcomingInvoices>>,
  notices: [] as Awaited<ReturnType<typeof recentNotifications>>,
};

export default async function Dashboard() {
  const { data, error } = await safeLoad(async () => {
    const [stats, balances, months, categories, transfers, upcoming, notices] = await Promise.all([
      getStats(), latestBalances(), monthlySpending(), spendingByCategory(30), transferStats(), upcomingInvoices(5), recentNotifications(5),
    ]);
    return { stats, balances, months, categories, transfers, upcoming, notices };
  }, empty);
  const { stats, balances, months, categories, transfers, upcoming, notices } = data;
  const totalBalance = balances.reduce((s, b) => s + b.balanceCents, 0);
  const lastUpdate = balances.map((b) => b.takenAt).sort().at(-1);
  const thisMonth = months.at(-1)?.spendCents ?? 0;
  const prevMonth = months.at(-2)?.spendCents ?? 0;
  const change = prevMonth ? Math.round(((thisMonth - prevMonth) / prevMonth) * 100) : null;

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">{new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}</p>
          <h1>Overview</h1>
        </div>
        <div className="row">
          <Link className="btn secondary" href="/accounts">Refresh balances</Link>
          <Link className="btn" href="/capture">Capture invoice</Link>
        </div>
      </div>

      {error && <p className="alert amber" style={{ marginBottom: 16 }}>{error}</p>}
      {(stats.review > 0 || transfers.ready > 0 || stats.overdue > 0) && (
        <div className="stack" style={{ marginBottom: 20 }}>
          {transfers.ready > 0 && <Link className="alert amber" href="/transfers"><b>{transfers.ready} transfer{transfers.ready > 1 ? "s" : ""} ready</b> – approve in your banking app.</Link>}
          {stats.review > 0 && <Link className="alert" href="/invoices?filter=review"><b>{stats.review} imported invoice{stats.review > 1 ? "s" : ""}</b> waiting for your review.</Link>}
          {stats.overdue > 0 && <Link className="alert danger" href="/invoices?filter=open"><b>{stats.overdue} overdue</b> invoice{stats.overdue > 1 ? "s" : ""}.</Link>}
        </div>
      )}

      <div className="grid">
        <div className="card accent kpi">
          <small>Total balance</small>
          <strong>{balances.length ? eurCents(totalBalance) : "–"}</strong>
          <span className="hint">{lastUpdate ? `${balances.length} account${balances.length > 1 ? "s" : ""} · updated ${formatDate(lastUpdate)}` : "Fetch your accounts to see balances"}</span>
        </div>
        <div className="card kpi">
          <small>Open invoices</small>
          <strong>{eurCents(stats.openCents)}</strong>
          <span className="hint">{stats.openCount} open{stats.overdue ? ` · ${stats.overdue} overdue` : ""}</span>
        </div>
        <div className="card kpi">
          <small>Due within 7 days</small>
          <strong>{eurCents(stats.dueSoonCents)}</strong>
          <span className="hint">{stats.dueSoon} invoice{stats.dueSoon === 1 ? "" : "s"}</span>
        </div>
        <div className="card kpi">
          <small>Spent this month</small>
          <strong>{eurCents(thisMonth)}</strong>
          <span className="hint">{change === null ? `Paid invoices: ${eurCents(stats.paidCents)}` : `${change > 0 ? "+" : ""}${change}% vs. last month`}</span>
        </div>
      </div>

      <div className="grid section" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))" }}>
        <section className="card">
          <div className="spread" style={{ marginBottom: 8 }}><h2>Spending per month</h2><small>last 6 months</small></div>
          {months.some((m) => m.spendCents > 0) ? <MonthlySpendChart data={months} /> : <p className="empty">No bank transactions yet.</p>}
        </section>
        <section className="card">
          <div className="spread" style={{ marginBottom: 12 }}><h2>Spending by category</h2><small>last 30 days</small></div>
          {categories.length ? <CategoryChart data={categories} /> : <p className="empty">No bank transactions yet.</p>}
        </section>
      </div>

      <div className="grid section" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))" }}>
        <section>
          <div className="spread" style={{ marginBottom: 12 }}><h2>Next payments</h2><Link href="/invoices" className="muted">All invoices</Link></div>
          <div className="list">
            {upcoming.map((i) => (
              <Link key={i.id} href={`/invoices/${i.id}`} className="list-item" style={{ textDecoration: "none" }}>
                <div><span className="title">{i.sender}</span><span className="meta">Due {formatDate(i.due)}</span></div>
                <span className="amount">{eurCents(i.amountCents)}</span>
              </Link>
            ))}
            {!upcoming.length && <p className="empty">Nothing due. Nice.</p>}
          </div>
        </section>
        <section>
          <div className="spread" style={{ marginBottom: 12 }}><h2>Transfers & activity</h2><Link href="/transfers" className="muted">Transfers</Link></div>
          <div className="list">
            <div className="list-item">
              <div><span className="title">Scheduled transfers</span><span className="meta">{transfers.scheduled} waiting for their date or balance</span></div>
              <span className="amount">{eurCents(transfers.pendingCents)}</span>
            </div>
            {notices.map((n) => (
              <Link key={n.id} href={n.url} className="list-item" style={{ textDecoration: "none" }}>
                <div><span className="title">{n.title}</span><span className="meta">{n.body}</span></div>
                <small className="muted">{formatDate(n.createdAt)}</small>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
