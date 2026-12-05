import * as Sentry from "@sentry/nextjs";
import { getAdapter } from "@/lib/banks";
import { BankRequestError, describeCode } from "@/lib/banks/errors";
import type { AccountOverview, FetchResult } from "@/lib/banks/types";
import { categorize, saveOverview, storePin } from "@/lib/bankData";
import { encryptionConfigured } from "@/lib/crypto";
import { runTriggers } from "@/lib/transfers";

const statusFor = { bank_rejected: 502, client: 502, tan_session: 410, login_guard: 429 } as const;

// Shared by the web route /api/accounts and the app route /api/v1/accounts/fetch.
// { bank, pin, tanMethodId?, tanMedia? } starts a fetch.
// { bank, pin, sessionId, tan? } continues a pending TAN step (omit `tan` for app approval).
// `savePin: true` stores the PIN encrypted for daily automatic balance checks once the fetch succeeds.
// `store: false` (the iPhone and iPad apps, which keep bank data on the device) saves nothing: no
// balances, no transactions, no PIN. Balance triggers are still checked against the fetched balances.
export async function handleBankRequest(readBody: () => Promise<any>, route: string): Promise<{ status: number; body: unknown }> {
  const started = performance.now();
  const context = {
    "http.request.method": "POST",
    "http.route": route,
    bank: "unknown",
    stage: "parse_request",
  };
  try {
    const body = await readBody();
    const { bank, pin, sessionId, tan, tanMethodId, tanMedia, savePin } = body;
    const store = body.store !== false;
    context.bank = bank === "postbank" || bank === "unicredit" ? bank : "unknown";
    context.stage = "select_bank";
    const adapter = getAdapter(String(bank));
    if (typeof pin !== "string" || !pin) throw new Error("Enter your PIN.");
    let result: FetchResult;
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
    if (result.status === "done") result = { ...result, accounts: withCategories(result.accounts) };
    const persisted = result.status !== "done" ? undefined
      : store ? await persist(String(bank), pin, result, savePin === true)
      : await passThrough(String(bank), result);
    const attributes = {
      ...context, "http.response.status_code": 200, duration_ms: performance.now() - started,
      result: result.status, tan_method_id: result.selectedTanMethodId ?? "",
      fints_codes: codesOf(result.bankAnswers).join(", "),
    };
    console.info("Bank account fetch completed", attributes);
    Sentry.logger.info("Bank account fetch completed", attributes);
    return { status: 200, body: persisted ? { ...result, persisted } : result };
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
    return { status, body: bankError ? { error, stage: bankError.stage, ...bankError.diagnostics } : { error } };
  }
}

// Saves balances and transactions, re-evaluates balance triggers and optionally stores the PIN.
// Failures here never fail the fetch itself; the UI shows what was not saved.
async function persist(bank: string, pin: string, result: Extract<FetchResult, { status: "done" }>, savePin: boolean) {
  const out = { data: false, pin: false, triggers: 0, pinError: "", stored: true };
  try {
    await saveOverview(bank, result.accounts);
    out.data = true;
    out.triggers = await runTriggers();
  } catch (e) {
    console.error("Saving bank data failed", { bank, error_type: (e as Error).name });
  }
  if (savePin) {
    if (!encryptionConfigured()) out.pinError = "ENCRYPTION_KEY is not configured, so the PIN was not saved.";
    else {
      try {
        await storePin(bank, pin, result.selectedTanMethodId, result.selectedTanMedia);
        out.pin = true;
      } catch (e) {
        out.pinError = "The PIN could not be saved.";
        console.error("Storing the PIN failed", { bank, error_type: (e as Error).name });
      }
    }
  }
  return out;
}

// Not stored: only the balance triggers see the balances, for this one check.
async function passThrough(bank: string, result: Extract<FetchResult, { status: "done" }>) {
  const out = { data: false, pin: false, triggers: 0, pinError: "", stored: false };
  const takenAt = new Date().toISOString();
  const balances = result.accounts.filter((a) => a.balance !== null).map((a) => ({
    bank, iban: a.iban ?? a.label, label: a.label, currency: a.currency, balanceCents: Math.round((a.balance ?? 0) * 100), takenAt,
  }));
  try {
    out.triggers = await runTriggers(undefined, balances);
  } catch (e) {
    console.error("Checking balance triggers failed", { bank, error_type: (e as Error).name });
  }
  return out;
}

// The app stores transactions itself, so it gets the same spending category the server would save.
const withCategories = (accounts: AccountOverview[]) =>
  accounts.map((a) => ({ ...a, transactions: a.transactions.map((t) => ({ ...t, category: categorize(t) })) }));

const codesOf = (answers: { code: number }[]) =>
  Array.from(new Set(answers.map((a) => String(a.code).padStart(4, "0"))));

const errorType = (e: unknown) =>
  e instanceof TypeError ? "TypeError" : e instanceof RangeError ? "RangeError" :
  e instanceof SyntaxError ? "SyntaxError" : e instanceof Error ? "Error" : "UnknownError";
