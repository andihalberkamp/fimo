import TransferForm from "@/components/TransferForm";
import { centsToInput } from "@/components/InvoiceFields";
import { latestBalances } from "@/lib/bankData";
import { getInvoice } from "@/lib/invoices";
import { eurCents } from "@/lib/money";
import { parsePayAgain } from "@/lib/payAgain";
import { safeLoad } from "@/lib/safe";
import { newTransfer } from "../actions";

export type Query = Record<string, string | string[] | undefined>;

// The "Schedule a transfer" form with its defaults: from an invoice (?invoice=) or a booked
// payment ("Pay again"). Rendered as a full page and in the right-hand overlay.
export default async function NewTransfer({ query, headless = false }: { query: Query; headless?: boolean }) {
  const invoiceId = typeof query.invoice === "string" ? query.invoice : undefined;
  const again = parsePayAgain(query);
  const { data } = await safeLoad(async () => ({
    balances: await latestBalances(),
    invoice: invoiceId && /^[0-9a-f-]{36}$/i.test(invoiceId) ? await getInvoice(invoiceId) : null,
  }), { balances: [], invoice: null });
  const inv = data.invoice;
  const lead = inv ? `For the invoice from ${inv.sender}.`
    : again.recipientName ? `Paying ${again.recipientName} again. Check the details before scheduling.` : null;
  return (
    <>
      {!headless && (
        <div className="page-head"><div><p className="eyebrow">Transfers</p><h1>Schedule a transfer</h1>{lead && <p>{lead}</p>}</div></div>
      )}
      {headless && lead && <p className="muted" style={{ marginTop: 0 }}>{lead}</p>}
      <div style={{ maxWidth: 760 }}>
        <TransferForm action={newTransfer}
          accounts={data.balances.map((b) => ({ bank: b.bank, iban: b.iban, label: b.label, balance: eurCents(b.balanceCents, b.currency) }))}
          defaults={inv ? {
            invoiceId: inv.id, recipientName: inv.sender.slice(0, 70), recipientIban: inv.iban ?? "", recipientBic: inv.bic ?? "",
            amount: centsToInput(inv.amountCents), reference: inv.reference ?? inv.invoiceNumber ?? "", due: inv.due ?? undefined,
          } : {
            recipientName: again.recipientName, recipientIban: again.recipientIban, recipientBic: again.recipientBic,
            amount: again.amountCents ? centsToInput(again.amountCents) : undefined, reference: again.reference,
          }} />
      </div>
    </>
  );
}
