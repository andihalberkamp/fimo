import { createHash } from "node:crypto";
import { sql } from "./db";
import { decrypt, encrypt } from "./crypto";
import type { AccountOverview, Transaction } from "./banks/types";

// Rule-based spending categories for bank transactions (first match wins).
const rules: [string, RegExp][] = [
  ["Groceries", /\b(rewe|edeka|aldi|lidl|netto|penny|kaufland|dm[- ]drogerie|rossmann|denns|alnatura)/i],
  ["Shopping", /amazon|\bamzn\b|zalando|\botto\b|\bebay\b|\bikea\b|mediamarkt|\bsaturn\b|apple\.com|paypal/i],
  ["Housing", /miete|rent|hausverwaltung|nebenkosten|wohnung|grundsteuer/i],
  ["Utilities", /strom|\bgas\b|wasser|stadtwerke|vattenfall|\be\.?on\b|telekom|vodafone|\bo2\b|1&1|internet|rundfunk/i],
  ["Insurance", /versicherung|allianz|\bhuk\b|\bergo\b|\baxa\b|debeka|krankenkasse|\baok\b|\btk\b|barmer/i],
  ["Transport", /db vertrieb|deutsche bahn|\b(bvg|mvg|hvv|aral|shell|esso|jet|uber|bolt|sixt|flixbus)\b|tankstelle|parken/i],
  ["Dining", /restaurant|lieferando|wolt|cafe|café|bäckerei|baeckerei|mcdonald|burger|starbucks/i],
  ["Subscriptions", /netflix|spotify|disney|youtube|google \*|microsoft|adobe|\bdazn\b|audible/i],
  ["Health", /apotheke|arzt|zahnarzt|praxis|klinik|fitness|urban sports/i],
  ["Cash", /bargeld|geldautomat|\batm\b|\bcash\b/i],
  ["Taxes & fees", /finanzamt|steuer|gebühr|gebuehr|entgelt|kontoführung/i],
];

export function categorize(t: Pick<Transaction, "counterparty" | "reference" | "amount">): string {
  if (t.amount > 0) return /gehalt|lohn|salary|bezüge/i.test(`${t.counterparty} ${t.reference}`) ? "Income" : "Incoming";
  const text = `${t.counterparty} ${t.reference}`;
  return rules.find(([, re]) => re.test(text))?.[0] ?? "Other";
}

// Stable per-booking key so repeated fetches don't duplicate transactions.
export function fingerprint(bank: string, iban: string, t: Transaction, occurrence: number): string {
  return createHash("sha256")
    .update([bank, iban, t.date, t.amount.toFixed(2), t.counterparty, t.reference, occurrence].join("|"))
    .digest("hex");
}

export async function saveOverview(bank: string, accounts: AccountOverview[]) {
  for (const a of accounts) {
    const iban = a.iban ?? a.label;
    if (a.balance !== null) {
      await sql`INSERT INTO balance_snapshots (bank, iban, label, currency, balance_cents)
                VALUES (${bank}, ${iban}, ${a.label}, ${a.currency}, ${Math.round(a.balance * 100)})`;
    }
    const seen = new Map<string, number>();
    for (const t of a.transactions) {
      if (!t.date) continue;
      const base = [t.date, t.amount, t.counterparty, t.reference].join("|");
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      await sql`INSERT INTO bank_transactions (bank, iban, booked_on, amount_cents, counterparty, reference, category, fingerprint)
                VALUES (${bank}, ${iban}, ${t.date}, ${Math.round(t.amount * 100)}, ${t.counterparty}, ${t.reference},
                        ${categorize(t)}, ${fingerprint(bank, iban, t, n)})
                ON CONFLICT (fingerprint) DO NOTHING`;
    }
  }
}

export type LatestBalance = { bank: string; iban: string; label: string | null; currency: string; balanceCents: number; takenAt: string };

export async function latestBalances(): Promise<LatestBalance[]> {
  const rows = await sql`SELECT DISTINCT ON (bank, iban) bank, iban, label, currency, balance_cents, taken_at
                         FROM balance_snapshots ORDER BY bank, iban, taken_at DESC`;
  return rows.map((r) => ({
    bank: r.bank, iban: r.iban, label: r.label, currency: r.currency,
    balanceCents: Number(r.balance_cents), takenAt: new Date(r.taken_at).toISOString(),
  }));
}

// ---- Stored PINs (opt-in, encrypted) ----

const pinContext = (bank: string) => `bank-pin:${bank}`;

export type StoredCredential = {
  bank: string; tanMethodId: number | null; tanMedia: string | null; enabled: boolean;
  disabledReason: string | null; lastCheckAt: string | null; lastCheckStatus: string | null;
};

export async function storePin(bank: string, pin: string, tanMethodId: number | null, tanMedia: string | null) {
  await sql`INSERT INTO bank_credentials (bank, pin_encrypted, tan_method_id, tan_media)
            VALUES (${bank}, ${encrypt(pin, pinContext(bank))}, ${tanMethodId}, ${tanMedia})
            ON CONFLICT (bank) DO UPDATE SET pin_encrypted = EXCLUDED.pin_encrypted,
              tan_method_id = EXCLUDED.tan_method_id, tan_media = EXCLUDED.tan_media,
              enabled = true, disabled_reason = NULL`;
}

export async function deletePin(bank: string) {
  await sql`DELETE FROM bank_credentials WHERE bank = ${bank}`;
}

export async function listCredentials(): Promise<StoredCredential[]> {
  const rows = await sql`SELECT bank, tan_method_id, tan_media, enabled, disabled_reason, last_check_at, last_check_status
                         FROM bank_credentials ORDER BY bank`;
  return rows.map((r) => ({
    bank: r.bank, tanMethodId: r.tan_method_id, tanMedia: r.tan_media, enabled: r.enabled,
    disabledReason: r.disabled_reason, lastCheckAt: r.last_check_at ? new Date(r.last_check_at).toISOString() : null,
    lastCheckStatus: r.last_check_status,
  }));
}

export async function loadPin(bank: string): Promise<{ pin: string; tanMethodId: number | null; tanMedia: string | null } | null> {
  const [r] = await sql`SELECT pin_encrypted, tan_method_id, tan_media FROM bank_credentials WHERE bank = ${bank} AND enabled`;
  if (!r) return null;
  return { pin: decrypt(r.pin_encrypted, pinContext(bank)), tanMethodId: r.tan_method_id, tanMedia: r.tan_media };
}

export async function recordCheck(bank: string, status: string, disable = false) {
  await sql`UPDATE bank_credentials SET last_check_at = now(), last_check_status = ${status},
              enabled = enabled AND NOT ${disable}, disabled_reason = CASE WHEN ${disable} THEN ${status} ELSE disabled_reason END
            WHERE bank = ${bank}`;
}
