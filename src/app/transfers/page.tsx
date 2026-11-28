import Link from "next/link";
import { eurCents } from "@/lib/money";
import { statusBadge, triggerText } from "@/lib/transferLabels";
import { safeLoad } from "@/lib/safe";
import { listTransfers } from "@/lib/transfers";

export const dynamic = "force-dynamic";
export const metadata = { title: "Transfers" };

export default async function Transfers() {
  const { data: transfers, error } = await safeLoad(listTransfers, []);
  return (
    <>
      <div className="page-head">
        <div><p className="eyebrow">Transfers</p><h1>Scheduled transfers</h1>
          <p>Prepared by fimo, triggered by a date or your balance, approved by you in the banking app.</p></div>
        <Link className="btn" href="/transfers/new">New transfer</Link>
      </div>
      {error && <p className="alert amber">{error}</p>}
      <div className="list">
        {transfers.map((t) => {
          const [label, tone] = statusBadge[t.status];
          return (
            <Link key={t.id} href={`/transfers/${t.id}`} className="list-item" style={{ textDecoration: "none", opacity: t.status === "cancelled" ? 0.6 : 1 }}>
              <div style={{ minWidth: 0 }}>
                <span className="row" style={{ gap: 8 }}><span className="title">{t.recipientName}</span><span className={`badge ${tone}`}>{label}</span></span>
                <span className="meta">{triggerText(t)}{t.reference ? ` · ${t.reference}` : ""}</span>
              </div>
              <span className="amount">{eurCents(t.amountCents)}</span>
            </Link>
          );
        })}
        {!transfers.length && !error && <p className="empty">No transfers yet. Schedule one from an invoice or <Link href="/transfers/new">create one</Link>.</p>}
      </div>
    </>
  );
}
