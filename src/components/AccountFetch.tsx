"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { AccountOverview, BankDiagnostics, FetchResult, TanChallenge } from "@/lib/banks/types";
import { eur } from "@/lib/money";
import { canPayAgain, payAgainHref } from "@/lib/payAgain";

type Bank = "postbank" | "unicredit";
type ErrorBody = Partial<BankDiagnostics> & { error: string; stage?: string };
type Persisted = { data: boolean; pin: boolean; triggers: number; pinError: string };

const prefKey = (bank: Bank) => `fimo.tan.${bank}`;

// Only the TAN method and medium are remembered in the browser; never the PIN.
function loadPref(bank: Bank): { tanMethodId?: number; tanMedia?: string } {
  try { return JSON.parse(localStorage.getItem(prefKey(bank)) ?? "{}"); } catch { return {}; }
}
function savePref(bank: Bank, pref: { tanMethodId?: number; tanMedia?: string }) {
  try { localStorage.setItem(prefKey(bank), JSON.stringify(pref)); } catch { /* storage unavailable */ }
}

export default function AccountFetch({ storedBanks, encryption }: { storedBanks: string[]; encryption: boolean }) {
  const router = useRouter();
  const [bank, setBank] = useState<Bank>("postbank");
  const [pin, setPin] = useState("");
  const [tan, setTan] = useState("");
  const [savePin, setSavePin] = useState(false);
  const [tanMethodId, setTanMethodId] = useState<number | undefined>();
  const [tanMedia, setTanMedia] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [accounts, setAccounts] = useState<AccountOverview[] | null>(null);
  const [persisted, setPersisted] = useState<Persisted | null>(null);
  const [challenge, setChallenge] = useState<TanChallenge | null>(null);
  const [diag, setDiag] = useState<Partial<BankDiagnostics> & { stage?: string }>({});
  // The PIN is kept in memory only while a TAN step is pending, because every TAN message must be signed with it.
  const pinRef = useRef<string | null>(null);
  const saveRef = useRef(false);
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
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bank, pin: pinRef.current, savePin: saveRef.current, ...body }),
      });
      const j = (await r.json()) as (FetchResult & { persisted?: Persisted }) | ErrorBody;
      if (run !== runRef.current) return;
      const { bankAnswers, bankMessages, tanMethods, selectedTanMethodId, tanMedia: media, selectedTanMedia, decodeFailure } = j;
      setDiag({ bankAnswers, bankMessages, tanMethods, selectedTanMethodId, tanMedia: media, selectedTanMedia, decodeFailure,
        stage: "stage" in j ? j.stage : undefined });
      if (!r.ok || "error" in j) { setErr("error" in j ? j.error : "Request failed."); finish(); return; }
      if (j.status === "done") {
        setAccounts(j.accounts); setPersisted(j.persisted ?? null); finish();
        router.refresh(); // updates stored-PIN status and balances on the page
        return;
      }
      setChallenge(j);
      if (j.decoupled) pollRef.current = setTimeout(() => call({ sessionId: j.sessionId }), j.pollAfterSeconds * 1000);
    } catch { if (run === runRef.current) { setErr("Network error."); finish(); } }
    finally { setBusy(false); }
  }

  function start(e: React.FormEvent) {
    e.preventDefault();
    pinRef.current = pin; saveRef.current = savePin;
    setPin(""); setAccounts(null); setPersisted(null); setDiag({}); // clear the PIN field immediately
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
  const locked = !!challenge;

  return (
    <div className="stack" style={{ gap: 20 }}>
      <form onSubmit={start} className="card stack" style={{ gap: 16 }} autoComplete="off">
        <div className="form-grid">
          <label className="field"><span>Bank</span>
            <select className="input" value={bank} disabled={locked}
              onChange={(e) => { setBank(e.target.value as Bank); setDiag({}); setAccounts(null); }}>
              <option value="postbank">Postbank</option><option value="unicredit">UniCredit</option>
            </select>
          </label>
          <label className="field"><span>TAN method</span>
            <select className="input" value={tanMethodId ?? ""} onChange={(e) => chooseMethod(e.target.value)} disabled={locked}>
              <option value="">First offered by the bank</option>
              {methods.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.id}{m.decoupled ? ", app approval" : ""})</option>)}
              {tanMethodId && !methods.some((m) => m.id === tanMethodId) && <option value={tanMethodId}>Saved method {tanMethodId}</option>}
            </select>
          </label>
          {media.length > 1 && (
            <label className="field"><span>TAN medium</span>
              <select className="input" value={tanMedia ?? ""} onChange={(e) => chooseMedia(e.target.value)} disabled={locked}>
                <option value="">First registered</option>
                {media.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </label>
          )}
          <label className="field"><span>PIN</span>
            <input className="input" type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)}
              required autoComplete="off" disabled={locked} />
          </label>
        </div>
        <label className="check">
          <input type="checkbox" checked={savePin} onChange={(e) => setSavePin(e.target.checked)} disabled={locked || !encryption} />
          <span>
            Save PIN encrypted for automatic daily balance checks and balance triggers
            {storedBanks.includes(bank) && <> <span className="badge ok">saved for {bank}</span></>}
            <br /><small className="muted">{encryption
              ? "Stored with AES-256-GCM; the key lives only in the server environment. You can delete it any time in Settings."
              : "Unavailable: ENCRYPTION_KEY is not configured on the server."}</small>
          </span>
        </label>
        <div className="row">
          <button className="btn" disabled={busy || locked}>{busy && !locked ? "Connecting to bank…" : "Fetch accounts"}</button>
          <small className="muted">Each fetch logs in several times. After a failed login, check your PIN in the bank&apos;s app before retrying.</small>
        </div>
      </form>

      {challenge && (
        <form onSubmit={submitTan} className="card stack" style={{ gap: 12, borderColor: "var(--attention-line)", background: "var(--attention-soft)" }}>
          <div className="row"><span className="badge amber">{challenge.decoupled ? "App approval" : "TAN"}</span>
            <b>{challenge.decoupled ? "Approve in your banking app" : "Enter the TAN"}</b></div>
          {challenge.challenge && <span style={{ whiteSpace: "pre-wrap" }}>{challenge.challenge}</span>}
          {challenge.tanMediaName && <small className="muted">TAN medium: {challenge.tanMediaName}</small>}
          {challenge.photo && <img src={challenge.photo} alt="photoTAN challenge" style={{ maxWidth: 240 }} />}
          {challenge.decoupled ? (
            <small className="muted">{busy ? "Checking approval…" : `Checking again in ${challenge.pollAfterSeconds} s.`}</small>
          ) : (
            <input className="input" value={tan} onChange={(e) => setTan(e.target.value)} placeholder="TAN" required
              autoComplete="one-time-code" inputMode="numeric" style={{ maxWidth: 240 }} />
          )}
          <div className="row">
            {!challenge.decoupled && <button className="btn" disabled={busy}>{busy ? "Sending…" : "Send TAN"}</button>}
            <button type="button" className="btn secondary" onClick={() => { finish(); setErr("Cancelled. The bank dialog times out on its own."); }}>Cancel</button>
          </div>
        </form>
      )}

      {err && <p className="alert danger" role="alert">{err}</p>}
      {persisted && (
        <p className={`alert ${persisted.data && (!saveRef.current || persisted.pin) ? "ok" : "amber"}`} role="status">
          {persisted.data ? "Balances and transactions saved." : "Balances could not be saved (database)."}
          {persisted.triggers > 0 && ` ${persisted.triggers} transfer${persisted.triggers > 1 ? "s are" : " is"} now ready.`}
          {persisted.pin && " PIN saved for automatic checks."}
          {persisted.pinError && ` ${persisted.pinError}`}
        </p>
      )}

      {accounts && accounts.length === 0 && <p className="empty">The bank reported no accounts with statement access.</p>}
      {accounts?.map((a, i) => (
        <section key={a.iban ?? i} className="stack">
          <div className="card accent kpi">
            <small>{a.label}{a.iban ? ` · ${a.iban}` : ""}</small>
            <strong>{a.balance === null ? "unknown" : eur(a.balance, a.currency)}</strong>
          </div>
          <div className="list">
            {a.transactions.length === 0 && <p className="empty">No transactions in the last 30 days.</p>}
            {a.transactions.map((t, j) => (
              <div key={j} className="list-item">
                <div style={{ minWidth: 0 }}><span className="title">{t.counterparty || "–"}</span><span className="meta">{t.date} · {t.reference}</span></div>
                <div className="row" style={{ gap: 12, flexWrap: "nowrap" }}>
                  <span className={`amount ${t.amount >= 0 ? "pos" : "neg"}`}>{eur(t.amount, a.currency)}</span>
                  {a.currency === "EUR" && canPayAgain(t) && (
                    <Link className="btn secondary small" href={payAgainHref(t)}
                      title={t.counterpartyIban ? "Schedule this payment again" : "Schedule this payment again (enter the IBAN, the bank did not report it)"}>
                      Pay again
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}

      {(diag.bankAnswers?.length || diag.bankMessages?.length || diag.decodeFailure) ? (
        <details className="card flat" open={!!err}>
          <summary>Bank messages{diag.stage ? ` (failed at ${diag.stage})` : ""}</summary>
          {diag.bankMessages?.map((m, i) => <p key={i}><b>{m.subject}</b><br />{m.text}</p>)}
          {diag.decodeFailure && (
            <div className="stack" style={{ gap: 6, marginBottom: 12 }}>
              <small className="muted">Reply outline for troubleshooting: segment names and lengths only, no account data.</small>
              <pre style={{ margin: 0, padding: 12, maxHeight: 320, overflow: "auto", background: "var(--white)", border: "1px solid var(--line)", borderRadius: 12, fontSize: ".75rem", whiteSpace: "pre-wrap" }}>
                {[`Failed in lib-fints: ${diag.decodeFailure.trace}`, ...diag.decodeFailure.replies.flatMap((r, i) => [`— reply ${i + 1} —`, ...r])].join("\n")}
              </pre>
            </div>
          )}
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Step</th><th>Code</th><th>Text</th></tr></thead>
              <tbody>
                {diag.bankAnswers?.map((a, i) => (
                  <tr key={i} style={{ color: a.code >= 9000 ? "var(--danger)" : undefined }}>
                    <td>{a.step}</td><td>{String(a.code).padStart(4, "0")}</td><td>{a.text}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ) : null}
    </div>
  );
}
