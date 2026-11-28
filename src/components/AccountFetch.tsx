"use client";
import { useEffect, useRef, useState } from "react";
import type { AccountOverview, BankDiagnostics, FetchResult, TanChallenge } from "@/lib/banks/types";

type Bank = "postbank" | "unicredit";
type ErrorBody = Partial<BankDiagnostics> & { error: string; stage?: string };

const eur = (n: number, currency = "EUR") => n.toLocaleString("en-IE", { style: "currency", currency });
const field = { padding: 14, borderRadius: 12, border: "1px solid var(--line)", minHeight: 44, font: "inherit" };
const prefKey = (bank: Bank) => `fimo.tan.${bank}`;

// Only the TAN method and medium are remembered; never the PIN.
function loadPref(bank: Bank): { tanMethodId?: number; tanMedia?: string } {
  try { return JSON.parse(localStorage.getItem(prefKey(bank)) ?? "{}"); } catch { return {}; }
}
function savePref(bank: Bank, pref: { tanMethodId?: number; tanMedia?: string }) {
  try { localStorage.setItem(prefKey(bank), JSON.stringify(pref)); } catch { /* storage unavailable */ }
}

export default function AccountFetch() {
  const [bank, setBank] = useState<Bank>("postbank");
  const [pin, setPin] = useState("");
  const [tan, setTan] = useState("");
  const [tanMethodId, setTanMethodId] = useState<number | undefined>();
  const [tanMedia, setTanMedia] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [accounts, setAccounts] = useState<AccountOverview[] | null>(null);
  const [challenge, setChallenge] = useState<TanChallenge | null>(null);
  const [diag, setDiag] = useState<Partial<BankDiagnostics> & { stage?: string }>({});
  // The PIN is kept in memory only while a TAN step is pending, because every TAN message must be signed with it.
  const pinRef = useRef<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const runRef = useRef(0); // bumped on finish/cancel so late responses are ignored

  useEffect(() => {
    const pref = loadPref(bank);
    setTanMethodId(pref.tanMethodId); setTanMedia(pref.tanMedia);
  }, [bank]);
  useEffect(() => () => { pinRef.current = null; if (pollRef.current) clearTimeout(pollRef.current); }, []);

  function finish() {
    runRef.current++; pinRef.current = null; setChallenge(null); setTan("");
    if (pollRef.current) clearTimeout(pollRef.current);
  }

  async function call(body: Record<string, unknown>) {
    const run = runRef.current;
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/accounts", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bank, pin: pinRef.current, ...body }),
      });
      const j = (await r.json()) as FetchResult | ErrorBody;
      if (run !== runRef.current) return;
      const { bankAnswers, bankMessages, tanMethods, selectedTanMethodId, tanMedia: media, selectedTanMedia } = j;
      setDiag({ bankAnswers, bankMessages, tanMethods, selectedTanMethodId, tanMedia: media, selectedTanMedia,
        stage: "stage" in j ? j.stage : undefined });
      if (!r.ok || "error" in j) { setErr("error" in j ? j.error : "Request failed."); finish(); return; }
      if (j.status === "done") { setAccounts(j.accounts); finish(); return; }
      setChallenge(j);
      if (j.decoupled) pollRef.current = setTimeout(() => call({ sessionId: j.sessionId }), j.pollAfterSeconds * 1000);
    } catch { if (run === runRef.current) { setErr("Network error."); finish(); } }
    finally { setBusy(false); }
  }

  function start(e: React.FormEvent) {
    e.preventDefault();
    pinRef.current = pin; setPin(""); setAccounts(null); setDiag({}); // clear the PIN field immediately
    call({ tanMethodId, tanMedia });
  }

  function submitTan(e: React.FormEvent) {
    e.preventDefault();
    if (!challenge) return;
    const value = tan; setTan("");
    call({ sessionId: challenge.sessionId, tan: value });
  }

  function chooseMethod(value: string) {
    const id = value ? Number(value) : undefined;
    setTanMethodId(id); setTanMedia(undefined); savePref(bank, { tanMethodId: id });
  }
  function chooseMedia(value: string) {
    setTanMedia(value || undefined); savePref(bank, { tanMethodId, tanMedia: value || undefined });
  }

  const methods = diag.tanMethods ?? [];
  const media = diag.tanMedia ?? [];

  return (
    <>
      <form onSubmit={start} className="card grid" autoComplete="off">
        <select value={bank} onChange={(e) => { setBank(e.target.value as Bank); setDiag({}); setAccounts(null); }}
          style={field} disabled={!!challenge} aria-label="Bank">
          <option value="postbank">Postbank</option><option value="unicredit">UniCredit</option>
        </select>
        <select value={tanMethodId ?? ""} onChange={(e) => chooseMethod(e.target.value)} style={field}
          disabled={!!challenge} aria-label="TAN method">
          <option value="">TAN method: first offered by the bank</option>
          {methods.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.id}{m.decoupled ? ", app approval" : ""})</option>)}
          {tanMethodId && !methods.some((m) => m.id === tanMethodId) && <option value={tanMethodId}>Saved method {tanMethodId}</option>}
        </select>
        {media.length > 1 && (
          <select value={tanMedia ?? ""} onChange={(e) => chooseMedia(e.target.value)} style={field} disabled={!!challenge} aria-label="TAN medium">
            <option value="">TAN medium: first registered</option>
            {media.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        )}
        <input type="password" inputMode="numeric" placeholder="PIN" value={pin} onChange={(e) => setPin(e.target.value)}
          required style={field} autoComplete="off" disabled={!!challenge} aria-label="PIN" />
        <button className="btn" disabled={busy || !!challenge}>{busy && !challenge ? "Loading…" : "Fetch"}</button>
      </form>
      <p><small>Each fetch logs in to the bank several times with this PIN. If a login fails, check your PIN in the bank&apos;s own app before trying again; repeated failures can lock it.</small></p>

      {challenge && (
        <form onSubmit={submitTan} className="card" style={{ margin: "16px 0", display: "grid", gap: 12 }}>
          <b>{challenge.decoupled ? "Approve in your banking app" : "TAN required"}</b>
          {challenge.challenge && <span style={{ whiteSpace: "pre-wrap" }}>{challenge.challenge}</span>}
          {challenge.tanMediaName && <small>TAN medium: {challenge.tanMediaName}</small>}
          {challenge.photo && <img src={challenge.photo} alt="photoTAN challenge" style={{ maxWidth: 240 }} />}
          {challenge.decoupled ? (
            <small>{busy ? "Checking approval…" : `Checking again in ${challenge.pollAfterSeconds} s.`}</small>
          ) : (
            <input value={tan} onChange={(e) => setTan(e.target.value)} placeholder="TAN" required style={field}
              autoComplete="one-time-code" inputMode="numeric" aria-label="TAN" />
          )}
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            {!challenge.decoupled && <button className="btn" disabled={busy}>{busy ? "Sending…" : "Send TAN"}</button>}
            <button type="button" className="btn" style={{ background: "var(--white)", border: "1px solid var(--line)" }}
              onClick={() => { finish(); setErr("Cancelled. The bank dialog times out on its own."); }}>Cancel</button>
          </div>
        </form>
      )}

      {err && <p className="login-error" role="alert">{err}</p>}

      {accounts && accounts.length === 0 && <p>The bank reported no accounts with statement access.</p>}
      {accounts?.map((a, i) => (
        <section key={a.iban ?? i} style={{ margin: "16px 0" }}>
          <div className="card accent" style={{ marginBottom: 8 }}>
            <small>{a.label}{a.iban ? ` · ${a.iban}` : ""}</small>
            <strong>{a.balance === null ? "unknown" : eur(a.balance, a.currency)}</strong>
          </div>
          <div style={{ display: "grid", gap: 8 }}>
            {a.transactions.length === 0 && <small>No transactions in the last 30 days.</small>}
            {a.transactions.map((t, j) => (
              <div key={j} className="card" style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                <div><b>{t.counterparty || "–"}</b><br /><small>{t.date} · {t.reference}</small></div><b>{eur(t.amount, a.currency)}</b>
              </div>
            ))}
          </div>
        </section>
      ))}

      {(diag.bankAnswers?.length || diag.bankMessages?.length) ? (
        <details className="card" style={{ margin: "16px 0" }} open={!!err}>
          <summary style={{ cursor: "pointer", minHeight: 44, display: "flex", alignItems: "center" }}>
            <b>Bank messages{diag.stage ? ` (failed at ${diag.stage})` : ""}</b>
          </summary>
          {diag.bankMessages?.map((m, i) => <p key={i}><b>{m.subject}</b><br />{m.text}</p>)}
          <div style={{ overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", width: "100%", fontSize: ".875rem" }}>
              <thead><tr><th align="left">Step</th><th align="left">Code</th><th align="left">Text</th></tr></thead>
              <tbody>
                {diag.bankAnswers?.map((a, i) => (
                  <tr key={i} style={{ borderTop: "1px solid var(--line)", color: a.code >= 9000 ? "#932b1e" : undefined }}>
                    <td style={{ padding: "6px 8px 6px 0" }}>{a.step}</td>
                    <td style={{ padding: "6px 8px 6px 0" }}>{String(a.code).padStart(4, "0")}</td>
                    <td style={{ padding: "6px 0" }}>{a.text}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ) : null}
    </>
  );
}
