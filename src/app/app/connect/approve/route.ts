import { NextResponse } from "next/server";
import { APP_REDIRECT_URI, createAuthCode, isValidChallenge } from "@/lib/apiAuth";

// Form target of /app/connect. The middleware has already checked the web session.
// Redirects only to the fixed app URI, never to a URL from the request.
export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin || origin !== new URL(req.url).origin) return new NextResponse("Forbidden", { status: 403 });

  const form = await req.formData();
  const challenge = form.get("challenge");
  const state = String(form.get("state") ?? "");
  if (!isValidChallenge(challenge) || !/^[A-Za-z0-9_-]{16,128}$/.test(state)) {
    return new NextResponse("Invalid request", { status: 400 });
  }
  const target = new URL(APP_REDIRECT_URI);
  target.searchParams.set("state", state);
  if (form.get("decision") === "allow") {
    target.searchParams.set("code", await createAuthCode(challenge, String(form.get("device") ?? "")));
  } else {
    target.searchParams.set("error", "access_denied");
  }
  return NextResponse.redirect(target.toString(), 303);
}
