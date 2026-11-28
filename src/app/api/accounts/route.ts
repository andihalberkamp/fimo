import { NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { FinTSError, HIRMG, HIRMS, ResponseError, TanRequiredError, getErrorCodeInfo } from "fints-lib";
import { getAdapter } from "@/lib/banks";

const finTsDescriptions: Record<string, string> = {
  "9050": "FinTS message partially failed",
  "9078": "FinTS product is not registered; dialog aborted",
  "3079": "Contact the banking software provider",
};

export async function POST(req: Request) {
  const started = performance.now();
  const context = {
    "http.request.method": "POST",
    "http.route": "/api/accounts",
    bank: "unknown",
    stage: "parse_request",
  };
  try {
    const { bank, pin } = await req.json();
    context.bank = bank === "postbank" || bank === "unicredit" ? bank : "unknown";
    context.stage = "select_bank";
    const adapter = getAdapter(String(bank));
    context.stage = "fetch_overview";
    const overview = await adapter.overview(String(pin));
    context.stage = "serialize_response";
    const response = NextResponse.json(overview);
    const attributes = {
      ...context, "http.response.status_code": 200, duration_ms: performance.now() - started,
    };
    console.info("Bank account fetch completed", attributes);
    Sentry.logger.info("Bank account fetch completed", attributes);
    return response;
  } catch (e) {
    // Bank errors can contain PINs and financial data; log only allowlisted context.
    // fints-lib's returnValues() reads only the first HIRMS and can hide the actual rejection.
    const codes = e instanceof ResponseError ?
      [...e.response.findSegments(HIRMG), ...e.response.findSegments(HIRMS)]
        .flatMap((segment) => Array.from(segment.returnValues.keys())) :
      e instanceof FinTSError ? [e.code] : [];
    const bankCodes = Array.from(new Set(codes)).filter((code) => /^[39]\d{3}$/.test(code));
    const attributes = {
      ...context, "http.response.status_code": 502, duration_ms: performance.now() - started,
      error_type: e instanceof TanRequiredError ? "TanRequiredError" :
        e instanceof ResponseError ? "ResponseError" : e instanceof FinTSError ? "FinTSError" :
        e instanceof TypeError ? "TypeError" : e instanceof RangeError ? "RangeError" :
        e instanceof SyntaxError ? "SyntaxError" : e instanceof Error ? "Error" : "UnknownError",
      fints_codes: bankCodes.join(", "),
      fints_errors: bankCodes.map((code) => finTsDescriptions[code] ??
        getErrorCodeInfo(code)?.description ?? "Unknown bank return code").join("; "),
    };
    console.error("Bank account fetch failed", attributes);
    Sentry.logger.error("Bank account fetch failed", attributes);
    const error = e instanceof ResponseError ?
      bankCodes.includes("9078") ?
        "The bank rejected this app's FinTS product registration (9078). Configure FINTS_PRODUCT_ID with the registration number issued for Fimo, then restart the app." :
        `Bank rejected the FinTS request${bankCodes.length ? ` (${bankCodes.join(", ")})` : ""}.` :
      e instanceof Error ? e.message : "Request failed.";
    return NextResponse.json({ error }, { status: 502 });
  }
}
