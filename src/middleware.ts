import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";

const open = ["/login", "/imprint", "/terms", "/logo.svg"];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (open.includes(pathname) || pathname.startsWith("/api/auth/")) return NextResponse.next();
  if (process.env.SESSION_SECRET && await getToken({ req, secret: process.env.SESSION_SECRET })) {
    return NextResponse.next();
  }
  return NextResponse.redirect(new URL("/login", req.url));
}

export const config = { matcher: ["/((?!_next|favicon.ico).*)"] };
