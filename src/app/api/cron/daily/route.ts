import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { checkAllBanks } from "@/lib/autoCheck";
import { getMailAccount } from "@/lib/mail/graph";
import { syncMailbox } from "@/lib/mail/import";
import { runTriggers } from "@/lib/transfers";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

// Daily job (Vercel Cron, see vercel.json): balance checks with stored PINs, transfer triggers, mailbox import.
// Vercel sends `Authorization: Bearer $CRON_SECRET`; without a configured secret the job refuses to run.
function authorized(req: Request) {
  const secret = process.env.CRON_SECRET;
  const header = req.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  return !!secret && header.length === expected.length && timingSafeEqual(Buffer.from(header), Buffer.from(expected));
}

export async function GET(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const started = performance.now();
  const summary: Record<string, unknown> = {};

  try {
    summary.banks = (await checkAllBanks()).map((o) => `${o.bank}:${o.status}`).join(", ");
  } catch (e) { summary.banks = `error:${(e as Error).name}`; }

  try { summary.transfers_ready = await runTriggers(); } catch (e) { summary.transfers_ready = `error:${(e as Error).name}`; }

  try {
    if (await getMailAccount()) {
      const r = await syncMailbox(180_000);
      summary.mail = `${r.imported} imported, ${r.skipped} skipped, ${r.errors} errors`;
    } else summary.mail = "not connected";
  } catch (e) { summary.mail = `error:${(e as Error).name}`; }

  const attributes = { "http.route": "/api/cron/daily", duration_ms: performance.now() - started, ...summary };
  console.info("Daily job finished", attributes);
  Sentry.logger.info("Daily job finished", attributes);
  return NextResponse.json(summary);
}
