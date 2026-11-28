import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { connectWithCode } from "@/lib/mail/graph";

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const back = (status: string) => {
    const res = NextResponse.redirect(new URL(`/settings?mail=${status}`, req.url));
    res.cookies.delete({ name: "fimo_mail_state", path: "/api/mail/callback" });
    return res;
  };
  const state = url.searchParams.get("state") ?? "";
  const expected = req.cookies.get("fimo_mail_state")?.value ?? "";
  if (!state || !expected || !same(state, expected)) return back("invalid_state");
  if (url.searchParams.get("error")) return back("denied");
  const code = url.searchParams.get("code");
  if (!code) return back("denied");
  try {
    await connectWithCode(code);
    return back("connected");
  } catch (e) {
    console.error("Mailbox connection failed", { error_type: (e as Error).name });
    return back("failed");
  }
}
