// Common interface for all banks (UniCredit, Postbank, more later).
// The PIN is passed on every call and never stored.
export type Transaction = {
  date: string; amount: number; counterparty: string; reference: string;
  counterpartyIban?: string; counterpartyBic?: string; // only when the bank reports a valid SEPA account
};

export type TanMethodInfo = { id: number; name: string; decoupled: boolean };

// A return message from the bank, tagged with the FinTS step that produced it.
export type BankAnswerInfo = { step: string; code: number; text: string };

export type BankMessage = { subject: string; text: string };

export type AccountOverview = {
  iban: string | null;
  label: string;
  currency: string;
  balance: number | null;
  transactions: Transaction[];
};

export type FetchOptions = { tanMethodId?: number; tanMedia?: string };

// Diagnostics returned with every result and error so the UI can show what the bank said.
export type BankDiagnostics = {
  tanMethods: TanMethodInfo[];
  selectedTanMethodId: number | null;
  tanMedia: string[];
  selectedTanMedia: string | null;
  bankAnswers: BankAnswerInfo[];
  bankMessages: BankMessage[];
  // Only after a reply could not be decoded: where lib-fints failed and the reply's outline (no account data).
  decodeFailure?: { trace: string; replies: string[][] };
};

export type TanChallenge = {
  status: "tan_required";
  sessionId: string;
  challenge: string;
  decoupled: boolean;
  tanMediaName: string | null;
  photo: string | null; // data URL for photoTAN images
  pollAfterSeconds: number;
};

export type FetchResult = BankDiagnostics & (
  | { status: "done"; accounts: AccountOverview[] }
  | TanChallenge
);

export interface BankAdapter {
  readonly id: "unicredit" | "postbank" | string;
  fetchAccounts(pin: string, options?: FetchOptions): Promise<FetchResult>;
  // Continues a pending TAN step; `tan` is omitted for decoupled approval (pushTAN, BestSign).
  continueWithTan(sessionId: string, pin: string, tan?: string): Promise<FetchResult>;
}
