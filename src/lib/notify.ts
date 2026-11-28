import * as webpush from "web-push";
import { sql } from "./db";
import { accessToken, getMailAccount, sendMail } from "./mail/graph";

// Notifications go to three places: the in-app log, web push on subscribed devices and,
// if a mailbox is connected, an email to yourself. Failures never break the calling job.

export type Notice = { kind: "invoice_imported" | "transfer_ready" | "bank_check" | "test"; title: string; body: string; url: string };

export const pushConfigured = () => Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);

function setupPush() {
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:owner@example.invalid",
    process.env.VAPID_PUBLIC_KEY ?? "", process.env.VAPID_PRIVATE_KEY ?? "");
}

export async function saveSubscription(sub: { endpoint: string; keys: { p256dh: string; auth: string } }) {
  if (!/^https:\/\//.test(sub.endpoint)) throw new Error("Invalid push subscription.");
  await sql`INSERT INTO push_subscriptions (endpoint, p256dh, auth) VALUES (${sub.endpoint}, ${sub.keys.p256dh}, ${sub.keys.auth})
            ON CONFLICT (endpoint) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`;
}

export async function removeSubscription(endpoint: string) {
  await sql`DELETE FROM push_subscriptions WHERE endpoint = ${endpoint}`;
}

export async function notify(n: Notice): Promise<{ push: number; email: boolean }> {
  const result = { push: 0, email: false };
  try {
    await sql`INSERT INTO notifications (kind, title, body, url) VALUES (${n.kind}, ${n.title}, ${n.body}, ${n.url})`;
  } catch (e) { console.error("Notification log failed", { kind: n.kind, error_type: (e as Error).name }); }

  if (pushConfigured()) {
    setupPush();
    const subs = await sql`SELECT endpoint, p256dh, auth FROM push_subscriptions`.catch(() => []);
    for (const s of subs) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify({ title: n.title, body: n.body, url: n.url }), { TTL: 24 * 3600 });
        result.push++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await removeSubscription(s.endpoint); // expired subscription
        else console.error("Push notification failed", { kind: n.kind, status: status ?? "unknown" });
      }
    }
  }

  if (process.env.NOTIFY_BY_EMAIL !== "false") {
    try {
      const account = await getMailAccount();
      const token = account && (await accessToken());
      if (account && token) {
        const link = `${process.env.NEXTAUTH_URL?.replace(/\/$/, "") ?? ""}${n.url}`;
        await sendMail(token, process.env.NOTIFY_EMAIL || account.email, `fimo: ${n.title}`, `${n.body}\n\n${link}`);
        result.email = true;
      }
    } catch (e) { console.error("Email notification failed", { kind: n.kind, error_type: (e as Error).name }); }
  }
  return result;
}

export type LoggedNotice = Notice & { id: number; createdAt: string };

export async function recentNotifications(limit = 8): Promise<LoggedNotice[]> {
  const rows = await sql`SELECT id, kind, title, body, url, created_at FROM notifications ORDER BY created_at DESC LIMIT ${limit}`;
  return rows.map((r) => ({ id: Number(r.id), kind: r.kind, title: r.title, body: r.body, url: r.url, createdAt: new Date(r.created_at).toISOString() }));
}
