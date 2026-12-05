import { NextResponse } from "next/server";
import { exchangeCode, revokeDevice } from "@/lib/apiAuth";
import { apiRoute } from "@/lib/api";

// POST { code, codeVerifier } exchanges the one-time code from fimo://auth for a device token.
// This is the only /api/v1 call without a token.
export async function POST(req: Request) {
  let body: { code?: unknown; codeVerifier?: unknown } = {};
  try { body = await req.json(); } catch { /* handled below */ }
  if (typeof body.code !== "string" || typeof body.codeVerifier !== "string") {
    return NextResponse.json({ error: "Expected code and codeVerifier." }, { status: 400 });
  }
  try {
    const result = await exchangeCode(body.code, body.codeVerifier);
    if (!result) return NextResponse.json({ error: "The sign-in code is invalid or expired. Sign in again." }, { status: 400 });
    console.info("App device connected", { device_id: result.id });
    return NextResponse.json({ token: result.token, deviceId: result.id, deviceName: result.name },
      { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("App token exchange failed", { error_type: (e as Error).name });
    return NextResponse.json({ error: "Signing in failed." }, { status: 500 });
  }
}

// DELETE signs this device out by revoking its own token.
export const DELETE = apiRoute("auth/token", async (_req, { device }) => {
  await revokeDevice(device.id);
  return { ok: true };
});
