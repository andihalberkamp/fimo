import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { getAdapter } from "@/lib/banks";
import { BankRequestError, describeCode } from "@/lib/banks/errors";

// Decoupled approval and multi-account fetches can take a while.
export const maxDuration = 60;

const statusFor = { bank_rejected: 502, client: 502, tan_session: 410, login_guard: 429 } as const;

// POST { bank, pin, tanMethodId?, tanMedia? } starts a fetch.
// POST { bank, pin, sessionId, tan? } continues a pending TAN step (omit `tan` for app approval).
export async function POST(req: Request) {
  const started = performance.now();
  const context = {
    "http.request.method": "POST",
    "http.route": "/api/accounts",
    bank: "unknown",
    stage: "parse_request",
  };
  try {
    const body = await req.json();
    const { bank, pin, sessionId, tan, tanMethodId, tanMedia } = body;
    context.bank = bank === "postbank" || bank === "unicredit" ? bank : "unknown";
    context.stage = "select_bank";
    const adapter = getAdapter(String(bank));
    if (typeof pin !== "string" || !pin) throw new Error("Enter your PIN.");
    let result;
    if (sessionId) {
      context.stage = "continue_tan";
      result = await adapter.continueWithTan(String(sessionId), pin, typeof tan === "string" ? tan : undefined);
    } else {
      context.stage = "fetch_accounts";
      result = await adapter.fetchAccounts(pin, {
        tanMethodId: Number.isInteger(tanMethodId) ? tanMethodId : undefined,
        tanMedia: typeof tanMedia === "string" && tanMedia ? tanMedia : undefined,
      });
    }
    const response = NextResponse.json(result);
    const attributes = {
      ...context, "http.response.status_code": 200, duration_ms: performance.now() - started,
      result: result.status, tan_method_id: result.selectedTanMethodId ?? "",
      fints_codes: codesOf(result.bankAnswers).join(", "),
    };
    console.info("Bank account fetch completed", attributes);
    Sentry.logger.info("Bank account fetch completed", attributes);
    return response;
  } catch (e) {
    // Bank texts, error messages, PINs and login names must never reach the logs; log allowlisted context only.
    const bankError = e instanceof BankRequestError ? e : null;
    const status = bankError ? statusFor[bankError.kind] : 502;
    const bankCodes = bankError ? bankError.codes.filter((code) => /^[39]\d{3}$/.test(code)) : [];
    const attributes = {
      ...context, "http.response.status_code": status, duration_ms: performance.now() - started,
      error_type: bankError ? bankError.causeName ?? "BankRequestError" : errorType(e),
      error_kind: bankError?.kind ?? "",
      fints_stage: bankError?.stage ?? "",
      fints_codes: bankCodes.join(", "),
      fints_errors: bankCodes.map(describeCode).join("; "),
    };
    console.error("Bank account fetch failed", attributes);
    Sentry.logger.error("Bank account fetch failed", attributes);
    const error = e instanceof Error ? e.message : "Request failed.";
    return NextResponse.json(bankError ? { error, stage: bankError.stage, ...bankError.diagnostics } : { error }, { status });
  }
}

const codesOf = (answers: { code: number }[]) =>
  Array.from(new Set(answers.map((a) => String(a.code).padStart(4, "0"))));

const errorType = (e: unknown) =>
  e instanceof TypeError ? "TypeError" : e instanceof RangeError ? "RangeError" :
  e instanceof SyntaxError ? "SyntaxError" : e instanceof Error ? "Error" : "UnknownError";
