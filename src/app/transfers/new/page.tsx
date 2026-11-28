import TransferForm from "@/components/TransferForm";
import { centsToInput } from "@/components/InvoiceFields";
import { latestBalances } from "@/lib/bankData";
import { getInvoice } from "@/lib/invoices";
import { eurCents } from "@/lib/money";
import { safeLoad } from "@/lib/safe";
import { newTransfer } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "New transfer" };

export default async function NewTransfer({ searchParams }: { searchParams: Promise<{ invoice?: string }> }) {
  const { invoice: invoiceId } = await searchParams;
  const { data } = await safeLoad(async () => ({
    balances: await latestBalances(),
    invoice: invoiceId && /^[0-9a-f-]{36}$/i.test(invoiceId) ? await getInvoice(invoiceId) : null,
  }), { balances: [], invoice: null });
  const inv = data.invoice;
  return (
    <>
      <div className="page-head"><div><p className="eyebrow">Transfers</p><h1>Schedule a transfer</h1>
        {inv && <p>For the invoice from {inv.sender}.</p>}</div></div>
      <div style={{ maxWidth: 760 }}>
        <TransferForm action={newTransfer}
          accounts={data.balances.map((b) => ({ bank: b.bank, iban: b.iban, label: b.label, balance: eurCents(b.balanceCents, b.currency) }))}
          defaults={inv ? {
            invoiceId: inv.id, recipientName: inv.sender.slice(0, 70), recipientIban: inv.iban ?? "", recipientBic: inv.bic ?? "",
            amount: centsToInput(inv.amountCents), reference: inv.reference ?? inv.invoiceNumber ?? "", due: inv.due ?? undefined,
          } : {}} />
      </div>
    </>
  );
}
