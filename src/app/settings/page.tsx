import MailSyncButton from "@/components/MailSyncButton";
import PushSettings from "@/components/PushSettings";
import UiModeToggle from "@/components/UiModeToggle";
import { listDevices } from "@/lib/apiAuth";
import { listCredentials } from "@/lib/bankData";
import { encryptionConfigured } from "@/lib/crypto";
import { extractionConfigured } from "@/lib/extract";
import { getMailAccount, mailConfigured } from "@/lib/mail/graph";
import { formatDate } from "@/lib/money";
import { pushConfigured } from "@/lib/notify";
import { safeLoad } from "@/lib/safe";
import { disconnectDevice, disconnectMailbox, forgetPin } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Settings" };

const mailMessages: Record<string, [string, string]> = {
  connected: ["ok", "Mailbox connected. fimo searches it every morning."],
  denied: ["amber", "Access was not granted."],
  failed: ["danger", "Connecting the mailbox failed. Check MS_CLIENT_ID, MS_CLIENT_SECRET and the redirect URI."],
  invalid_state: ["danger", "The sign-in could not be verified. Please try again."],
  not_configured: ["amber", "Set MS_CLIENT_ID and MS_CLIENT_SECRET first (see README)."],
};

export default async function Settings({ searchParams }: { searchParams: Promise<{ mail?: string }> }) {
  const { mail: mailStatus } = await searchParams;
  const { data, error } = await safeLoad(async () => ({ creds: await listCredentials(), mail: await getMailAccount(), devices: await listDevices() }),
    { creds: [], mail: null, devices: [] });
  const checks: [string, boolean, string][] = [
    ["Database", !!process.env.DATABASE_URL, "DATABASE_URL"],
    ["Encryption for stored secrets", encryptionConfigured(), "ENCRYPTION_KEY"],
    ["Invoice reading (Claude)", extractionConfigured(), "ANTHROPIC_API_KEY"],
    ["Mailbox (Microsoft)", mailConfigured(), "MS_CLIENT_ID, MS_CLIENT_SECRET"],
    ["Push notifications", pushConfigured(), "VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY"],
    ["Daily job", !!process.env.CRON_SECRET, "CRON_SECRET"],
  ];
  const notice = mailStatus ? mailMessages[mailStatus] : undefined;

  return (
    <>
      <div className="page-head"><div><p className="eyebrow">Settings</p><h1>Settings</h1></div></div>
      {error && <p className="alert amber" style={{ marginBottom: 16 }}>{error}</p>}
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,420px),1fr))", alignItems: "start" }}>
        <section className="card stack">
          <h2>Display</h2>
          <UiModeToggle variant="settings" />
        </section>
        <section className="card stack">
          <h2>Notifications</h2>
          <p className="muted" style={{ margin: 0 }}>Get notified about new invoices, transfers that are ready and bank checks that need you.</p>
          <PushSettings publicKey={process.env.VAPID_PUBLIC_KEY ?? null} />
        </section>

        <section className="card stack">
          <h2>Mailbox (Hotmail / Outlook.com)</h2>
          {notice && <p className={`alert ${notice[0]}`}>{notice[1]}</p>}
          {data.mail ? (
            <>
              <p style={{ margin: 0 }}>Connected: <b>{data.mail.email}</b><br />
                <small className="muted">Last search: {data.mail.lastSyncAt ? formatDate(data.mail.lastSyncAt) : "never"}{data.mail.lastSyncStatus ? ` · ${data.mail.lastSyncStatus}` : ""}</small></p>
              <p className="muted" style={{ margin: 0 }}>Invoice PDFs and Amazon order emails are read automatically and wait for your review. Notification emails are sent to this address.</p>
              <MailSyncButton />
              <form action={disconnectMailbox}><button className="btn danger small">Disconnect</button></form>
            </>
          ) : (
            <>
              <p className="muted" style={{ margin: 0 }}>fimo reads your mail with read access only, finds invoices (including Amazon) and imports them for review. It also sends you notification emails.</p>
              <div><a className="btn" href="/api/mail/connect">Connect mailbox</a></div>
            </>
          )}
        </section>

        <section className="card stack">
          <h2>Stored bank PINs</h2>
          <p className="muted" style={{ margin: 0 }}>Used only for the daily read-only balance check. After a rejected login the PIN is disabled automatically so it cannot get locked.</p>
          {data.creds.length ? (
            <div className="list">
              {data.creds.map((c) => (
                <div key={c.bank} className="list-item">
                  <div>
                    <span className="row" style={{ gap: 8 }}><span className="title">{c.bank}</span>
                      <span className={`badge ${c.enabled ? "ok" : "danger"}`}>{c.enabled ? "active" : "disabled"}</span></span>
                    <span className="meta">{c.lastCheckAt ? `Last check ${formatDate(c.lastCheckAt)}: ${c.lastCheckStatus}` : "Not checked yet"}
                      {c.disabledReason ? ` · disabled after ${c.disabledReason}` : ""}</span>
                  </div>
                  <form action={forgetPin}><input type="hidden" name="bank" value={c.bank} /><button className="btn danger small">Delete PIN</button></form>
                </div>
              ))}
            </div>
          ) : <p className="empty">No PIN stored. Opt in when fetching on the Accounts page.</p>}
        </section>

        <section className="card stack">
          <h2>Connected apps</h2>
          <p className="muted" style={{ margin: 0 }}>iPhone, iPad and Mac apps signed in to fimo. Disconnecting signs the device out on its next request.</p>
          {data.devices.length ? (
            <div className="list">
              {data.devices.map((d) => (
                <div key={d.id} className="list-item">
                  <div><span className="title">{d.name}</span>
                    <span className="meta">Connected {formatDate(d.createdAt)} · {d.lastUsedAt ? `last used ${formatDate(d.lastUsedAt)}` : "not used yet"}</span></div>
                  <form action={disconnectDevice}><input type="hidden" name="id" value={d.id} /><button className="btn danger small">Disconnect</button></form>
                </div>
              ))}
            </div>
          ) : <p className="empty">No app connected. Sign in from the fimo app with this server&apos;s address.</p>}
        </section>

        <section className="card stack">
          <h2>Setup status</h2>
          <div className="list">
            {checks.map(([label, ok, vars]) => (
              <div key={label} className="list-item">
                <div><span className="title">{label}</span><span className="meta">{vars}</span></div>
                <span className={`badge ${ok ? "ok" : "amber"}`}>{ok ? "configured" : "missing"}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
