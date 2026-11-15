import { NextRequest, NextResponse } from "next/server";
import { sessionToken } from "@/lib/auth";

const open = ["/login", "/imprint", "/terms", "/logo.svg"];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (open.includes(pathname)) return NextResponse.next();
  if (req.cookies.get("fimo_session")?.value === (await sessionToken())) return NextResponse.next();
  return NextResponse.redirect(new URL("/login", req.url));
}

export const config = { matcher: ["/((?!_next|favicon.ico).*)"] };
