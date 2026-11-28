import Link from "next/link";
import { notFound } from "next/navigation";
import InvoiceEditor from "@/components/InvoiceEditor";
import { centsToInput } from "@/components/InvoiceFields";
import { getInvoice } from "@/lib/invoices";
import { eurCents, formatDate } from "@/lib/money";
import { removeInvoice, saveInvoice, togglePaid } from "../actions";

export const dynamic = "force-dynamic";

export default async function InvoiceDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const invoice = await getInvoice(id);
  if (!invoice) notFound();
  const fileUrl = `/api/invoices/${invoice.id}/file`;

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow"><Link href="/invoices">Invoices</Link> / {invoice.source}</p>
          <h1>{invoice.sender}</h1>
          <p>{eurCents(invoice.amountCents)} · {invoice.status === "paid" ? "paid" : invoice.due ? `due ${formatDate(invoice.due)}` : "no due date"}</p>
        </div>
        <div className="row">
          {invoice.status === "open" && invoice.iban && !invoice.needsReview && (
            <Link className="btn" href={`/transfers/new?invoice=${invoice.id}`}>Schedule transfer</Link>
          )}
          <form action={togglePaid}>
            <input type="hidden" name="id" value={invoice.id} /><input type="hidden" name="paid" value={String(invoice.status !== "paid")} />
            <button className="btn secondary">{invoice.status === "paid" ? "Mark as open" : "Mark paid"}</button>
          </form>
        </div>
      </div>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,420px),1fr))", alignItems: "start" }}>
        <InvoiceEditor action={saveInvoice.bind(null, invoice.id)} needsReview={invoice.needsReview} defaults={{
          sender: invoice.sender, amount: centsToInput(invoice.amountCents), iban: invoice.iban, bic: invoice.bic,
          reference: invoice.reference, invoiceNumber: invoice.invoiceNumber, invoiceDate: invoice.invoiceDate,
          due: invoice.due, category: invoice.category,
        }} />
        <div className="stack">
          {invoice.hasFile ? (
            <div className="card flat stack">
              <div className="spread"><h2>Document</h2><a className="btn small secondary" href={fileUrl} target="_blank" rel="noopener">Open</a></div>
              <iframe src={fileUrl} title="Invoice document" style={{ width: "100%", height: 480, border: 0, borderRadius: 12, background: "#fff" }} />
            </div>
          ) : <p className="empty">No document stored.</p>}
          <form action={removeInvoice}>
            <input type="hidden" name="id" value={invoice.id} />
            <button className="btn danger">Delete invoice</button>
          </form>
        </div>
      </div>
    </>
  );
}
