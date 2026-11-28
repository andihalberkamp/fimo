import Link from "next/link";
import { getInvoices, type Invoice } from "@/lib/invoices";
import { eurCents, formatDate } from "@/lib/money";
import { safeLoad } from "@/lib/safe";
import { togglePaid } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Invoices" };

const filters = [
  { key: "all", label: "All" }, { key: "review", label: "To review" }, { key: "open", label: "Open" }, { key: "paid", label: "Paid" },
] as const;
type Filter = (typeof filters)[number]["key"];

const sourceLabel: Record<Invoice["source"], string> = { manual: "Manual", photo: "Photo", email: "Email", amazon: "Amazon" };

function statusBadge(i: Invoice) {
  if (i.needsReview) return <span className="badge amber">Review</span>;
  if (i.status === "paid") return <span className="badge ok">Paid</span>;
  if (i.due && i.due < new Date().toISOString().slice(0, 10)) return <span className="badge danger">Overdue</span>;
  return <span className="badge">Open</span>;
}

export default async function Invoices({ searchParams }: { searchParams: Promise<{ filter?: string }> }) {
  const { filter: raw } = await searchParams;
  const filter: Filter = filters.some((f) => f.key === raw) ? (raw as Filter) : "all";
  const { data: invoices, error } = await safeLoad(() => getInvoices(filter), []);

  return (
    <>
      <div className="page-head">
        <div><p className="eyebrow">Invoices</p><h1>Bills & receipts</h1><p>Imported from your mailbox, captured by photo or added by hand.</p></div>
        <Link className="btn" href="/capture">Add invoice</Link>
      </div>
      <nav className="row" aria-label="Filter" style={{ marginBottom: 16 }}>
        {filters.map((f) => (
          <Link key={f.key} href={f.key === "all" ? "/invoices" : `/invoices?filter=${f.key}`}
            className={`btn small ${f.key === filter ? "dark" : "secondary"}`} aria-current={f.key === filter ? "page" : undefined}>{f.label}</Link>
        ))}
      </nav>
      {error && <p className="alert amber">{error}</p>}
      <div className="list">
        {invoices.map((i) => (
          <div key={i.id} className="list-item">
            <Link href={`/invoices/${i.id}`} style={{ textDecoration: "none", minWidth: 0, flex: 1 }}>
              <span className="row" style={{ gap: 8 }}><span className="title">{i.sender}</span>{statusBadge(i)}</span>
              <span className="meta">
                {i.due ? `Due ${formatDate(i.due)}` : "No due date"} · {sourceLabel[i.source]}{i.category ? ` · ${i.category}` : ""}
              </span>
            </Link>
            <div className="row" style={{ gap: 8, justifyContent: "flex-end" }}>
              <span className="amount">{eurCents(i.amountCents)}</span>
              {i.status === "open" && !i.needsReview && (
                <form action={togglePaid}><input type="hidden" name="id" value={i.id} /><input type="hidden" name="paid" value="true" />
                  <button className="btn small secondary">Mark paid</button></form>
              )}
            </div>
          </div>
        ))}
        {!invoices.length && !error && <p className="empty">No invoices here yet. <Link href="/capture">Capture one</Link> or connect your mailbox in <Link href="/settings">Settings</Link>.</p>}
      </div>
    </>
  );
}
