import { categories } from "./categories";
import { isValidIban, normalizeIban } from "./epc";
import { parseAmountToCents } from "./money";

// Input validation shared by the web forms (FormData) and the JSON API (plain objects).
// Errors carry user-facing messages.

export type Fields = FormData | Record<string, unknown>;

const raw = (f: Fields, k: string): string => {
  const v = f instanceof FormData ? f.get(k) : f[k];
  return typeof v === "string" ? v : typeof v === "number" ? String(v) : "";
};
const text = (f: Fields, k: string, max = 200) => raw(f, k).trim().slice(0, max) || null;
const date = (f: Fields, k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(raw(f, k)) ? raw(f, k) : null);
const bic = (f: Fields, k: string) => raw(f, k).replace(/\s/g, "").toUpperCase().slice(0, 11) || null;

// Amounts: the web form sends text ("1.234,56"); the API may send integer cents as `amountCents`.
function cents(f: Fields, textKey: string, centsKey: string): number | null {
  const c = f instanceof FormData ? null : f[centsKey];
  if (typeof c === "number") return Number.isSafeInteger(c) ? c : null;
  return parseAmountToCents(raw(f, textKey));
}

export function parseInvoiceInput(f: Fields) {
  const sender = text(f, "sender");
  const amountCents = cents(f, "amount", "amountCents");
  if (!sender) throw new Error("Enter the sender.");
  if (amountCents === null || amountCents <= 0) throw new Error("Enter a valid amount.");
  const ibanRaw = text(f, "iban", 50);
  const iban = ibanRaw ? normalizeIban(ibanRaw) : null;
  if (iban && !isValidIban(iban)) throw new Error("The IBAN is not valid.");
  const category = text(f, "category");
  return {
    sender, amountCents, iban, bic: bic(f, "bic"),
    reference: text(f, "reference", 140), invoiceNumber: text(f, "invoiceNumber", 100),
    invoiceDate: date(f, "invoiceDate"), due: date(f, "due"),
    category: category && (categories as readonly string[]).includes(category) ? category : null,
  };
}

export function parseTransferInput(f: Fields) {
  const bank = raw(f, "bank");
  if (bank !== "postbank" && bank !== "unicredit") throw new Error("Choose the bank to pay from.");
  const recipientName = text(f, "recipientName", 70);
  if (!recipientName) throw new Error("Enter the recipient.");
  const recipientIban = normalizeIban(raw(f, "recipientIban").slice(0, 50));
  if (!isValidIban(recipientIban)) throw new Error("The recipient IBAN is not valid.");
  const amountCents = cents(f, "amount", "amountCents");
  if (!amountCents || amountCents <= 0) throw new Error("Enter a valid amount.");
  const triggerType = raw(f, "triggerType") === "balance" ? "balance" : "date";
  const executeOn = date(f, "executeOn");
  if (triggerType === "date" && !executeOn) throw new Error("Choose the execution date.");
  const threshold = cents(f, "threshold", "balanceThresholdCents");
  if (triggerType === "balance" && (threshold === null || threshold < amountCents)) {
    throw new Error("The balance threshold must be at least the transfer amount.");
  }
  const invoiceId = raw(f, "invoiceId");
  return {
    invoiceId: /^[0-9a-f-]{36}$/i.test(invoiceId) ? invoiceId : null,
    bank, fromIban: text(f, "fromIban", 50), recipientName, recipientIban, recipientBic: bic(f, "recipientBic"),
    amountCents, reference: text(f, "reference", 140) ?? "", triggerType,
    executeOn: triggerType === "date" ? executeOn : null,
    balanceThresholdCents: triggerType === "balance" ? threshold : null,
  } as const;
}
