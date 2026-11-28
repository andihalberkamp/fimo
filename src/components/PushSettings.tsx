"use client";
import { useEffect, useState } from "react";

const toKey = (base64: string) => {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
};

export default function PushSettings({ publicKey }: { publicKey: string | null }) {
  const [supported, setSupported] = useState(true);
  const [subscribed, setSubscribed] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) { setSupported(false); return; }
    navigator.serviceWorker.register("/sw.js").then((reg) => reg.pushManager.getSubscription()).then((s) => setSubscribed(!!s)).catch(() => setSupported(false));
  }, []);

  async function enable() {
    if (!publicKey) return;
    setBusy(true); setMsg("");
    try {
      if ((await Notification.requestPermission()) !== "granted") throw new Error("Notifications are blocked for this site.");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(publicKey) });
      const r = await fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
      if (!r.ok) throw new Error((await r.json()).error ?? "Subscription failed.");
      setSubscribed(true); setMsg("This device will receive notifications.");
    } catch (e) { setMsg(e instanceof Error ? e.message : "Subscription failed."); }
    setBusy(false);
  }

  async function disable() {
    setBusy(true);
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (sub) {
      await fetch("/api/push", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
      await sub.unsubscribe();
    }
    setSubscribed(false); setMsg("Notifications disabled on this device."); setBusy(false);
  }

  async function test() {
    setBusy(true);
    const r = await fetch("/api/push/test", { method: "POST" }).then((x) => x.json()).catch(() => null);
    setMsg(r ? `Sent to ${r.push} device${r.push === 1 ? "" : "s"}${r.email ? " and by email" : ""}.` : "Sending failed.");
    setBusy(false);
  }

  if (!publicKey) return <p className="muted">Push is not configured. Set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY (see README).</p>;
  if (!supported) return <p className="muted">This browser does not support web push. On iPhone and iPad, add fimo to the home screen first (Share → Add to Home Screen) and open it from there.</p>;
  return (
    <div className="stack">
      <div className="row">
        {subscribed
          ? <button className="btn secondary" onClick={disable} disabled={busy}>Disable on this device</button>
          : <button className="btn" onClick={enable} disabled={busy}>Enable on this device</button>}
        <button className="btn ghost" onClick={test} disabled={busy}>Send test</button>
      </div>
      {msg && <p className="alert" role="status">{msg}</p>}
    </div>
  );
}
