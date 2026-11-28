import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { authorizeUrl, mailConfigured } from "@/lib/mail/graph";

// Starts the Microsoft sign-in for the mailbox; the state cookie protects the callback against CSRF.
export async function GET(req: Request) {
  if (!mailConfigured()) return NextResponse.redirect(new URL("/settings?mail=not_configured", req.url));
  const state = randomBytes(24).toString("base64url");
  const res = NextResponse.redirect(authorizeUrl(state));
  res.cookies.set("fimo_mail_state", state, {
    httpOnly: true, secure: new URL(req.url).protocol === "https:", sameSite: "lax", maxAge: 600, path: "/api/mail/callback",
  });
  return res;
}
