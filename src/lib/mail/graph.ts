import { sql } from "../db";
import { decrypt, encrypt } from "../crypto";

// Microsoft Graph access for a personal Outlook.com/Hotmail mailbox (OAuth 2.0 authorization code flow).
// The refresh token is stored encrypted; Microsoft rotates it on every refresh, so the new one is saved each time.

const tenant = () => process.env.MS_TENANT || "consumers";
const authority = () => `https://login.microsoftonline.com/${tenant()}/oauth2/v2.0`;
export const SCOPES = "offline_access User.Read Mail.Read Mail.Send";
const GRAPH = "https://graph.microsoft.com/v1.0";
const tokenContext = "mail-refresh-token:microsoft";

export const mailConfigured = () => Boolean(process.env.MS_CLIENT_ID && process.env.MS_CLIENT_SECRET && process.env.NEXTAUTH_URL);
export const redirectUri = () => `${process.env.NEXTAUTH_URL?.replace(/\/$/, "")}/api/mail/callback`;

export function authorizeUrl(state: string) {
  const q = new URLSearchParams({
    client_id: process.env.MS_CLIENT_ID ?? "", response_type: "code", redirect_uri: redirectUri(),
    response_mode: "query", scope: SCOPES, state, prompt: "select_account",
  });
  return `${authority()}/authorize?${q}`;
}

async function tokenRequest(params: Record<string, string>) {
  const res = await fetch(`${authority()}/token`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.MS_CLIENT_ID ?? "", client_secret: process.env.MS_CLIENT_SECRET ?? "", scope: SCOPES, ...params,
    }),
  });
  const json = await res.json().catch(() => ({}));
  // Error descriptions can echo request data; surface only the OAuth error code.
  if (!res.ok || !json.access_token) throw new Error(`Microsoft sign-in failed (${json.error ?? res.status}).`);
  return json as { access_token: string; refresh_token?: string };
}

export async function connectWithCode(code: string) {
  const tokens = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri() });
  if (!tokens.refresh_token) throw new Error("Microsoft did not return a refresh token (offline_access missing).");
  const me = await graph<{ mail?: string; userPrincipalName?: string }>(tokens.access_token, "/me?$select=mail,userPrincipalName");
  const email = me.mail || me.userPrincipalName || "unknown";
  await sql`INSERT INTO mail_accounts (provider, email, refresh_token_encrypted)
            VALUES ('microsoft', ${email}, ${encrypt(tokens.refresh_token, tokenContext)})
            ON CONFLICT (provider) DO UPDATE SET email = EXCLUDED.email,
              refresh_token_encrypted = EXCLUDED.refresh_token_encrypted, last_sync_status = NULL`;
  return email;
}

export type MailAccount = { email: string; lastSyncAt: string | null; lastSyncStatus: string | null };

export async function getMailAccount(): Promise<MailAccount | null> {
  const [r] = await sql`SELECT email, last_sync_at, last_sync_status FROM mail_accounts WHERE provider = 'microsoft'`;
  return r ? { email: r.email, lastSyncAt: r.last_sync_at ? new Date(r.last_sync_at).toISOString() : null, lastSyncStatus: r.last_sync_status } : null;
}

export async function disconnectMail() {
  await sql`DELETE FROM mail_accounts WHERE provider = 'microsoft'`;
}

// Returns a fresh access token, or null when no mailbox is connected.
export async function accessToken(): Promise<string | null> {
  const [r] = await sql`SELECT refresh_token_encrypted FROM mail_accounts WHERE provider = 'microsoft'`;
  if (!r || !mailConfigured()) return null;
  const tokens = await tokenRequest({ grant_type: "refresh_token", refresh_token: decrypt(r.refresh_token_encrypted, tokenContext) });
  if (tokens.refresh_token) {
    await sql`UPDATE mail_accounts SET refresh_token_encrypted = ${encrypt(tokens.refresh_token, tokenContext)} WHERE provider = 'microsoft'`;
  }
  return tokens.access_token;
}

export async function graph<T>(token: string, path: string, init: RequestInit & { prefer?: string } = {}): Promise<T> {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  if (init.prefer) headers.Prefer = init.prefer;
  const res = await fetch(path.startsWith("https://") ? path : `${GRAPH}${path}`, { ...init, headers });
  if (!res.ok) throw new Error(`Microsoft Graph request failed (${res.status}).`);
  return (res.status === 202 || res.status === 204 ? undefined : await res.json()) as T;
}

export type GraphMessage = {
  id: string;
  subject: string | null;
  receivedDateTime: string;
  hasAttachments: boolean;
  bodyPreview: string;
  from?: { emailAddress?: { name?: string; address?: string } };
};

export async function listMessagesSince(token: string, since: Date, max = 200): Promise<GraphMessage[]> {
  const q = new URLSearchParams({
    $filter: `receivedDateTime ge ${since.toISOString()}`, $orderby: "receivedDateTime desc", $top: "50",
    $select: "id,subject,receivedDateTime,hasAttachments,bodyPreview,from",
  });
  let url: string | undefined = `/me/messages?${q}`;
  const out: GraphMessage[] = [];
  while (url && out.length < max) {
    const page: { value: GraphMessage[]; "@odata.nextLink"?: string } = await graph(token, url);
    out.push(...page.value);
    url = page["@odata.nextLink"];
  }
  return out.slice(0, max);
}

export async function messageText(token: string, id: string): Promise<string> {
  const m = await graph<{ body?: { content?: string } }>(token, `/me/messages/${id}?$select=body`, { prefer: 'outlook.body-content-type="text"' });
  return m.body?.content ?? "";
}

export type GraphAttachment = { id: string; name: string; contentType: string; size: number; contentBytes?: string; "@odata.type": string };

export async function attachments(token: string, id: string): Promise<GraphAttachment[]> {
  const page = await graph<{ value: GraphAttachment[] }>(token, `/me/messages/${id}/attachments`);
  return page.value.filter((a) => a["@odata.type"] === "#microsoft.graph.fileAttachment");
}

export async function sendMail(token: string, to: string, subject: string, text: string) {
  await graph(token, "/me/sendMail", {
    method: "POST",
    body: JSON.stringify({
      message: { subject, body: { contentType: "Text", content: text }, toRecipients: [{ emailAddress: { address: to } }] },
      saveToSentItems: false,
    }),
  });
}
