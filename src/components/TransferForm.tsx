"use client";
import { useActionState, useState } from "react";

type Account = { bank: string; iban: string; label: string | null; balance: string };
type Defaults = { invoiceId?: string; recipientName?: string; recipientIban?: string; recipientBic?: string; amount?: string; reference?: string; due?: string };

export default function TransferForm({ action, accounts, defaults }: {
  action: (prev: { error?: string } | undefined, f: FormData) => Promise<{ error?: string } | undefined>;
  accounts: Account[]; defaults: Defaults;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const [trigger, setTrigger] = useState<"date" | "balance">("date");
  const [bank, setBank] = useState(accounts[0]?.bank ?? "postbank");
  const bankAccounts = accounts.filter((a) => a.bank === bank);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <form action={formAction} className="stack" style={{ gap: 20 }}>
      <input type="hidden" name="invoiceId" value={defaults.invoiceId ?? ""} />
      <section className="card stack" style={{ gap: 16 }}>
        <h2>Recipient</h2>
        <div className="form-grid">
          <label className="field full"><span>Name</span><input className="input" name="recipientName" defaultValue={defaults.recipientName} required maxLength={70} /></label>
          <label className="field full"><span>IBAN</span><input className="input" name="recipientIban" defaultValue={defaults.recipientIban} required spellCheck={false} autoComplete="off" /></label>
          <label className="field"><span>BIC (optional)</span><input className="input" name="recipientBic" defaultValue={defaults.recipientBic} autoComplete="off" /></label>
          <label className="field"><span>Amount (€)</span><input className="input" name="amount" defaultValue={defaults.amount} required inputMode="decimal" /></label>
          <label className="field full"><span>Payment reference</span><input className="input" name="reference" defaultValue={defaults.reference} maxLength={140} /></label>
        </div>
      </section>

      <section className="card stack" style={{ gap: 16 }}>
        <h2>Pay from</h2>
        <div className="form-grid">
          <label className="field"><span>Bank</span>
            <select className="input" name="bank" value={bank} onChange={(e) => setBank(e.target.value)}>
              <option value="postbank">Postbank</option><option value="unicredit">UniCredit</option>
            </select>
          </label>
          <label className="field"><span>Account</span>
            <select className="input" name="fromIban" defaultValue="">
              <option value="">{bankAccounts.length ? "First account of this bank" : "No balance fetched yet"}</option>
              {bankAccounts.map((a) => <option key={a.iban} value={a.iban}>{a.label ?? a.iban} · {a.balance}</option>)}
            </select>
          </label>
        </div>
      </section>

      <section className="card stack" style={{ gap: 16 }}>
        <h2>When</h2>
        <div className="row" role="radiogroup" aria-label="Trigger">
          {(["date", "balance"] as const).map((t) => (
            <label key={t} className={`btn ${trigger === t ? "dark" : "secondary"}`} style={{ cursor: "pointer" }}>
              <input type="radio" name="triggerType" value={t} checked={trigger === t} onChange={() => setTrigger(t)} style={{ position: "absolute", opacity: 0 }} />
              {t === "date" ? "On a date" : "When balance reaches"}
            </label>
          ))}
        </div>
        {trigger === "date" ? (
          <label className="field" style={{ maxWidth: 280 }}><span>Execution date</span>
            <input className="input" type="date" name="executeOn" min={today} defaultValue={defaults.due && defaults.due >= today ? defaults.due : today} required />
          </label>
        ) : (
          <label className="field" style={{ maxWidth: 280 }}><span>Balance at least (€)</span>
            <input className="input" name="threshold" inputMode="decimal" required placeholder="e.g. 2.000,00" />
          </label>
        )}
        <p className="muted" style={{ margin: 0 }}>
          {trigger === "date"
            ? "On that morning fimo notifies you and shows the transfer ready to approve."
            : "Checked whenever balances are fetched – automatically every morning if you saved your PIN in Accounts."}
          {" "}You always approve the payment yourself in your banking app.
        </p>
      </section>

      {state?.error && <p className="alert danger" role="alert">{state.error}</p>}
      <div className="row"><button className="btn" disabled={pending}>{pending ? "Saving…" : "Schedule transfer"}</button></div>
    </form>
  );
}
