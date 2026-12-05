import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { buildEpc } from "@/lib/epc";
import { eurCents, formatDate } from "@/lib/money";
import { getTransfer } from "@/lib/transfers";
import { changeStatus } from "../actions";
import { statusBadge, triggerText } from "@/lib/transferLabels";

export const dynamic = "force-dynamic";

function StatusButton({ id, status, label, tone = "secondary" }: { id: string; status: string; label: string; tone?: string }) {
  return (
    <form action={changeStatus}>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="status" value={status} />
      <button className={`btn ${tone}`}>{label}</button>
    </form>
  );
}

export default async function TransferDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const t = await getTransfer(id);
  if (!t) notFound();
  const [label, tone] = statusBadge[t.status];
  const epc = buildEpc({ name: t.recipientName, iban: t.recipientIban, bic: t.recipientBic, amount: t.amountCents / 100, reference: t.reference });
  const qr = await QRCode.toString(epc, { type: "svg", errorCorrectionLevel: "M", margin: 0, color: { dark: "#24120d", light: "#ffffff" } });
  const rows: [string, string][] = [
    ["Recipient", t.recipientName], ["IBAN", t.recipientIban.replace(/(.{4})/g, "$1 ").trim()], ["BIC", t.recipientBic ?? "–"],
    ["Amount", eurCents(t.amountCents)], ["Reference", t.reference || "–"], ["Pay from", `${t.bank}${t.fromIban ? ` · ${t.fromIban}` : ""}`],
    ["Trigger", triggerText(t)], ["Triggered", t.triggeredAt ? `${formatDate(t.triggeredAt)}${t.triggeredBalanceCents !== null ? ` at ${eurCents(t.triggeredBalanceCents)}` : ""}` : "–"],
  ];

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow"><Link href="/transfers">Transfers</Link></p>
          <h1>{eurCents(t.amountCents)} to {t.recipientName}</h1>
          <p className="row" style={{ gap: 8 }}><span className={`badge ${tone}`}>{label}</span>{triggerText(t)}</p>
        </div>
        <div className="row">
          {(t.status === "ready" || t.status === "scheduled") && <StatusButton id={t.id} status="done" label="I have paid it" tone="" />}
          {t.status === "ready" && <StatusButton id={t.id} status="scheduled" label="Reschedule" />}
          {(t.status === "ready" || t.status === "scheduled") && <StatusButton id={t.id} status="cancelled" label="Cancel" tone="danger" />}
        </div>
      </div>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,320px),1fr))", alignItems: "start" }}>
        <section className={`card stack ${t.status === "ready" ? "" : "flat"}`} style={{ justifyItems: "center", textAlign: "center" }}>
          <h2>Scan with your banking app</h2>
          <div className="qr" role="img" aria-label="GiroCode for this transfer" dangerouslySetInnerHTML={{ __html: qr }} />
          <p className="muted" style={{ margin: 0 }}>Postbank and UniCredit apps read GiroCodes under “Scan & pay” / “Fotoüberweisung”. Check the data, then approve with BestSign or pushTAN.</p>
        </section>
        <section className="card">
          <h2 style={{ marginBottom: 8 }}>Details</h2>
          <table className="table"><tbody>
            {rows.map(([k, v]) => <tr key={k}><th scope="row" style={{ width: 120 }}>{k}</th><td style={{ wordBreak: "break-word" }}>{v}</td></tr>)}
          </tbody></table>
          {t.invoiceId && <p style={{ marginBottom: 0 }}><Link href={`/invoices/${t.invoiceId}`}>Open invoice</Link></p>}
        </section>
      </div>
    </>
  );
}
