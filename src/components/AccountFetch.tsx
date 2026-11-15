"use client";
import { useState } from "react";

type Tx = { date: string; amount: number; counterparty: string; reference: string };
const eur = (n: number) => n.toLocaleString("en-IE", { style: "currency", currency: "EUR" });
const field = { padding: 14, borderRadius: 12, border: "1px solid var(--line)", minHeight: 44 };

export default function AccountFetch() {
  const [bank, setBank] = useState("postbank");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [res, setRes] = useState<{ balance: number | null; transactions: Tx[] } | null>(null);

  async function go(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(""); setRes(null);
    try {
      const r = await fetch("/api/accounts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bank, pin }) });
      const j = await r.json();
      if (r.ok) setRes(j); else setErr(j.error);
    } catch { setErr("Network error."); }
    setPin(""); setBusy(false); // discard the PIN immediately
  }

  return (
    <>
      <form onSubmit={go} className="card grid" autoComplete="off">
        <select value={bank} onChange={(e) => setBank(e.target.value)} style={field}>
          <option value="postbank">Postbank</option><option value="unicredit">UniCredit</option>
        </select>
        <input type="password" inputMode="numeric" placeholder="PIN" value={pin} onChange={(e) => setPin(e.target.value)} required style={field} autoComplete="off" />
        <button className="btn" disabled={busy}>{busy ? "Loading…" : "Abrufen"}</button>
      </form>
      {err && <p>{err}</p>}
      {res && (
        <>
          <div className="card accent" style={{ margin: "16px 0" }}><small>Balance</small><strong>{res.balance === null ? "unknown" : eur(res.balance)}</strong></div>
          <div style={{ display: "grid", gap: 8 }}>
            {res.transactions.map((t, i) => (
              <div key={i} className="card" style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                <div><b>{t.counterparty || "–"}</b><br /><small>{t.date} · {t.reference}</small></div><b>{eur(t.amount)}</b>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}
