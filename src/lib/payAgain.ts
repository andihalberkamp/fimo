// "Pay again": turns a booked transaction into a prefilled /transfers/new link, e.g. to re-pay a
// direct debit the bank returned ("Lastschrift-Rückgabe") or to repeat an outgoing transfer.
import type { Transaction } from "./banks/types";

const returnedDebit = /r(ü|ue)ck(gabe|lastschrift|buchung)|retoure|return/i;
const returnPrefix = /^\s*(sepa[\s-]*)?(lastschrift[\s-]*)?(r(ü|ue)ckgabe|r(ü|ue)cklastschrift)[\s:.-]*/i;

// Outgoing payments can be repeated; incoming ones only when they are a returned debit.
export function canPayAgain(t: Transaction): boolean {
  return t.amount < 0 || (t.amount > 0 && returnedDebit.test(t.reference));
}

export function payAgainHref(t: Transaction): string {
  const p = new URLSearchParams();
  if (t.counterparty) p.set("name", t.counterparty.slice(0, 70));
  if (t.counterpartyIban) p.set("iban", t.counterpartyIban);
  if (t.counterpartyBic) p.set("bic", t.counterpartyBic);
  p.set("amount", String(Math.round(Math.abs(t.amount) * 100)));
  const reference = t.reference.replace(returnPrefix, "").trim().slice(0, 140);
  if (reference) p.set("reference", reference);
  return `/transfers/new?${p}`;
}

export type PayAgainDefaults = { recipientName?: string; recipientIban?: string; recipientBic?: string; amountCents?: number; reference?: string };

// Reads the link above back; anything malformed is dropped, the form validates again on submit.
export function parsePayAgain(q: Record<string, string | string[] | undefined>): PayAgainDefaults {
  const get = (k: string, max: number) => { const v = q[k]; return typeof v === "string" ? v.trim().slice(0, max) : ""; };
  const cents = Number(get("amount", 12));
  return {
    recipientName: get("name", 70) || undefined,
    recipientIban: get("iban", 50) || undefined,
    recipientBic: get("bic", 11) || undefined,
    amountCents: Number.isInteger(cents) && cents > 0 ? cents : undefined,
    reference: get("reference", 140) || undefined,
  };
}
