import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";

const open = ["/login", "/imprint", "/terms", "/logo.svg", "/icon.svg", "/manifest.webmanifest", "/sw.js",
  "/icon-192.png", "/icon-512.png", "/icon-maskable-512.png", "/apple-touch-icon.png"];
// Cron routes authenticate with CRON_SECRET themselves.
const openPrefixes = ["/api/auth/", "/api/cron/"];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (open.includes(pathname) || openPrefixes.some((p) => pathname.startsWith(p))) return NextResponse.next();
  if (process.env.SESSION_SECRET && await getToken({ req, secret: process.env.SESSION_SECRET })) {
    return NextResponse.next();
  }
  return NextResponse.redirect(new URL("/login", req.url));
}

export const config = { matcher: ["/((?!_next|favicon.ico).*)"] };
