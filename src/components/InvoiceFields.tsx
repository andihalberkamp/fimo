import { categories } from "@/lib/categories";

export type InvoiceDefaults = {
  sender?: string; amount?: string; iban?: string | null; bic?: string | null; reference?: string | null;
  invoiceNumber?: string | null; invoiceDate?: string | null; due?: string | null; category?: string | null;
};

// Shared invoice form fields; uncontrolled so that `key` changes reset them to new defaults.
export function InvoiceFields({ d = {} }: { d?: InvoiceDefaults }) {
  return (
    <div className="form-grid">
      <label className="field full"><span>Sender</span><input className="input" name="sender" defaultValue={d.sender ?? ""} required /></label>
      <label className="field"><span>Amount (€)</span><input className="input" name="amount" defaultValue={d.amount ?? ""} inputMode="decimal" required placeholder="0,00" /></label>
      <label className="field"><span>Due date</span><input className="input" name="due" type="date" defaultValue={d.due ?? ""} /></label>
      <label className="field"><span>Category</span>
        <select className="input" name="category" defaultValue={d.category ?? ""}>
          <option value="">–</option>{categories.map((c) => <option key={c}>{c}</option>)}
        </select>
      </label>
      <label className="field full"><span>IBAN</span><input className="input" name="iban" defaultValue={d.iban ?? ""} autoComplete="off" spellCheck={false} /></label>
      <label className="field"><span>BIC (optional)</span><input className="input" name="bic" defaultValue={d.bic ?? ""} autoComplete="off" /></label>
      <label className="field"><span>Invoice number</span><input className="input" name="invoiceNumber" defaultValue={d.invoiceNumber ?? ""} /></label>
      <label className="field"><span>Invoice date</span><input className="input" name="invoiceDate" type="date" defaultValue={d.invoiceDate ?? ""} /></label>
      <label className="field full"><span>Payment reference</span><input className="input" name="reference" defaultValue={d.reference ?? ""} maxLength={140} /></label>
    </div>
  );
}

export const centsToInput = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
