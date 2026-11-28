import { getAdapter } from "./banks";
import { BankRequestError, loginFailureCodes } from "./banks/errors";
import { listCredentials, loadPin, recordCheck, saveOverview } from "./bankData";
import { notify } from "./notify";

// Unattended balance check with a stored PIN (used by the daily cron).
// Safety rules: exactly one attempt per bank and run; any rejected login disables the stored PIN
// so that repeated cron runs can never lock it; a TAN request is never answered automatically.

export type CheckOutcome = { bank: string; status: "ok" | "tan_required" | "login_failed" | "error" | "skipped"; accounts?: number };

export async function checkBank(bank: string): Promise<CheckOutcome> {
  const stored = await loadPin(bank);
  if (!stored) return { bank, status: "skipped" };
  try {
    const result = await getAdapter(bank).fetchAccounts(stored.pin, {
      tanMethodId: stored.tanMethodId ?? undefined, tanMedia: stored.tanMedia ?? undefined,
    });
    if (result.status === "tan_required") {
      await recordCheck(bank, "tan_required");
      await notify({
        kind: "bank_check", title: `${bank}: approval needed`,
        body: "The bank asks for a TAN or app approval before fimo may read your balance again. Open Accounts and fetch once manually.",
        url: "/accounts",
      });
      return { bank, status: "tan_required" };
    }
    await saveOverview(bank, result.accounts);
    await recordCheck(bank, "ok");
    return { bank, status: "ok", accounts: result.accounts.length };
  } catch (e) {
    const err = e instanceof BankRequestError ? e : null;
    const loginRejected = !!err && (err.kind === "login_guard" || err.stage === "sync_initial" &&
      (err.kind === "bank_rejected" || err.codes.some((c) => loginFailureCodes.has(c))));
    const status = loginRejected ? "login_failed" : "error";
    await recordCheck(bank, err ? `${status}: ${err.codes.filter((c) => /^9/.test(c)).join(",") || err.kind}` : status, loginRejected);
    if (loginRejected) {
      await notify({
        kind: "bank_check", title: `${bank}: automatic check stopped`,
        body: "The bank rejected the stored PIN. fimo disabled automatic checks so your PIN cannot get locked. Fetch manually and save the PIN again.",
        url: "/settings",
      });
    }
    console.error("Automatic bank check failed", {
      bank, error_kind: err?.kind ?? "", fints_stage: err?.stage ?? "", fints_codes: err?.codes.join(", ") ?? "",
    });
    return { bank, status };
  }
}

export async function checkAllBanks(): Promise<CheckOutcome[]> {
  const out: CheckOutcome[] = [];
  for (const c of await listCredentials()) {
    out.push(c.enabled ? await checkBank(c.bank) : { bank: c.bank, status: "skipped" });
  }
  return out;
}
