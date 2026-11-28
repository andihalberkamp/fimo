import type { BankDiagnostics } from "./types";

export type BankErrorKind =
  | "bank_rejected" // the bank answered with an error code
  | "tan_session" // the pending TAN step expired or is unknown
  | "login_guard" // refused locally to protect the PIN from being locked
  | "client"; // library, network or configuration error

// Error raised by bank adapters. Its message is meant for the signed-in user only;
// logs must use `kind`, `stage` and the numeric codes, never the message.
export class BankRequestError extends Error {
  constructor(
    message: string,
    readonly kind: BankErrorKind,
    readonly stage: string,
    readonly diagnostics: BankDiagnostics,
    readonly causeName?: string,
  ) {
    super(message);
    this.name = "BankRequestError";
  }

  get codes(): string[] {
    return Array.from(new Set(this.diagnostics.bankAnswers.map((a) => String(a.code).padStart(4, "0"))));
  }
}

// Codes that usually mean the PIN or the login itself was rejected (bank-specific; the raw
// bank text is authoritative). Repeating such a login can lock the PIN.
export const loginFailureCodes = new Set(["9340", "9930", "9931", "9942"]);

export const finTsDescriptions: Record<string, string> = {
  "0010": "Message accepted",
  "0020": "Order executed",
  "0030": "TAN required",
  "1040": "BPD outdated; new version follows",
  "1050": "UPD outdated; new version follows",
  "3040": "More data available",
  "3060": "Partial warnings",
  "3076": "Strong customer authentication not required",
  "3079": "Contact the banking software provider",
  "3920": "Allowed TAN methods for this user",
  "3955": "Approve in the banking app (decoupled)",
  "3956": "Strong customer authentication still pending",
  "9010": "Order rejected",
  "9050": "FinTS message partially failed",
  "9075": "Strong customer authentication required",
  "9078": "FinTS product is not registered; dialog aborted",
  "9210": "Order rejected; function not supported or synchronization required",
  "9340": "PIN incorrect",
  "9800": "Dialog aborted",
  "9930": "Login rejected",
  "9931": "Access locked",
  "9942": "PIN incorrect",
};

export const describeCode = (code: string) => finTsDescriptions[code] ?? "Unknown bank return code";
