import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { sql } from "./db";

// Access for the native fimo apps (iOS, iPadOS, macOS).
//
// Sign-in uses the authorization-code flow with PKCE: the app opens /app/connect in a system browser
// sheet, you confirm there with your normal web session, and the app receives a one-time code on
// fimo://auth. It exchanges that code plus its PKCE verifier for a long-lived device token.
// Only SHA-256 hashes of codes and tokens are stored, so a database leak does not reveal them.

export const APP_REDIRECT_URI = "fimo://auth";
const CODE_TTL_MINUTES = 5;

export const hashSecret = (secret: string) => createHash("sha256").update(secret).digest("hex");
export const newSecret = (prefix: string) => `${prefix}_${randomBytes(32).toString("base64url")}`;

// PKCE S256: challenge = base64url(sha256(verifier)), verifier 43-128 characters (RFC 7636).
export function verifyPkce(verifier: string, challenge: string): boolean {
  if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(verifier)) return false;
  const expected = Buffer.from(createHash("sha256").update(verifier).digest("base64url"));
  const given = Buffer.from(challenge);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export const isValidChallenge = (c: unknown): c is string => typeof c === "string" && /^[A-Za-z0-9_-]{43}$/.test(c);

export function cleanDeviceName(raw: unknown): string {
  const name = typeof raw === "string" ? raw.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 60) : "";
  return name || "fimo app";
}

export async function createAuthCode(challenge: string, deviceName: string): Promise<string> {
  const code = newSecret("fimoc");
  await sql`DELETE FROM api_auth_codes WHERE expires_at < now()`;
  await sql`INSERT INTO api_auth_codes (code_hash, code_challenge, device_name, expires_at)
            VALUES (${hashSecret(code)}, ${challenge}, ${cleanDeviceName(deviceName)}, now() + ${CODE_TTL_MINUTES} * interval '1 minute')`;
  return code;
}

// Single use: the code row is deleted in the same statement that reads it.
export async function exchangeCode(code: string, verifier: string): Promise<{ token: string; id: string; name: string } | null> {
  const [row] = await sql`DELETE FROM api_auth_codes WHERE code_hash = ${hashSecret(code)}
                          RETURNING code_challenge, device_name, expires_at > now() AS valid`;
  if (!row || !row.valid || !verifyPkce(verifier, row.code_challenge)) return null;
  const token = newSecret("fimo");
  const [t] = await sql`INSERT INTO api_tokens (name, token_hash) VALUES (${row.device_name}, ${hashSecret(token)}) RETURNING id`;
  return { token, id: t.id, name: row.device_name };
}

export type ApiDevice = { id: string; name: string; createdAt: string; lastUsedAt: string | null };

export async function authenticateToken(token: string): Promise<ApiDevice | null> {
  if (!/^fimo_[A-Za-z0-9_-]{43}$/.test(token)) return null;
  // last_used_at is written at most once a minute to keep requests cheap.
  const [r] = await sql`UPDATE api_tokens SET last_used_at = CASE
        WHEN last_used_at IS NULL OR last_used_at < now() - interval '1 minute' THEN now() ELSE last_used_at END
      WHERE token_hash = ${hashSecret(token)} AND revoked_at IS NULL
      RETURNING id, name, created_at, last_used_at`;
  return r ? mapDevice(r) : null;
}

export const bearerToken = (req: Request) => req.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1] ?? null;

export async function listDevices(): Promise<ApiDevice[]> {
  const rows = await sql`SELECT id, name, created_at, last_used_at FROM api_tokens WHERE revoked_at IS NULL ORDER BY created_at DESC`;
  return rows.map(mapDevice);
}

export async function revokeDevice(id: string) {
  await sql`UPDATE api_tokens SET revoked_at = now() WHERE id = ${id} AND revoked_at IS NULL`;
}

const mapDevice = (r: Record<string, any>): ApiDevice => ({
  id: r.id, name: r.name, createdAt: new Date(r.created_at).toISOString(),
  lastUsedAt: r.last_used_at ? new Date(r.last_used_at).toISOString() : null,
});
