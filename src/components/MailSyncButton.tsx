"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function MailSyncButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  async function run() {
    setBusy(true); setMsg("Searching your mailbox… this can take a minute.");
    try {
      const r = await fetch("/api/mail/sync", { method: "POST" });
      const j = await r.json();
      setMsg(r.ok ? `${j.scanned} emails checked, ${j.candidates} candidates, ${j.imported} invoices imported${j.errors ? `, ${j.errors} errors` : ""}.` : j.error);
      router.refresh();
    } catch { setMsg("Network error."); }
    setBusy(false);
  }
  return (
    <div className="stack">
      <div><button className="btn" onClick={run} disabled={busy}>{busy ? "Searching…" : "Search now"}</button></div>
      {msg && <p className="alert" role="status">{msg}</p>}
    </div>
  );
}
