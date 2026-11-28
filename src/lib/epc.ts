// EPC QR code ("GiroCode"), the SEPA credit transfer QR printed on many German invoices.
// Spec: EPC069-12. Lines: BCD, version, charset, SCT, BIC, name, IBAN, EUR<amount>, purpose,
// structured reference, unstructured remittance text, information.

export type EpcPayment = {
  name: string;
  iban: string;
  bic: string | null;
  amount: number | null; // EUR
  reference: string;
};

export const normalizeIban = (iban: string) => iban.replace(/\s+/g, "").toUpperCase();

// ISO 13616 mod-97 check.
export function isValidIban(raw: string): boolean {
  const iban = normalizeIban(raw);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  const digits = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let rest = 0;
  for (const d of digits) rest = (rest * 10 + Number(d)) % 97;
  return rest === 1;
}

export function parseEpc(text: string): EpcPayment | null {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  if (lines[0]?.trim() !== "BCD" || lines[3]?.trim() !== "SCT") return null;
  const iban = normalizeIban(lines[6] ?? "");
  if (!isValidIban(iban)) return null;
  const amountLine = (lines[7] ?? "").trim();
  const amount = /^EUR\d+(\.\d{1,2})?$/.test(amountLine) ? Number(amountLine.slice(3)) : null;
  const structured = (lines[9] ?? "").trim();
  const text140 = (lines[10] ?? "").trim();
  return {
    name: (lines[5] ?? "").trim(),
    iban,
    bic: (lines[4] ?? "").trim() || null,
    amount,
    reference: structured || text140,
  };
}

export function buildEpc(p: { name: string; iban: string; bic?: string | null; amount: number; reference: string }): string {
  const amount = Math.round(p.amount * 100) / 100;
  if (!(amount >= 0.01 && amount <= 999999999.99)) throw new Error("Amount out of range for a GiroCode.");
  return [
    "BCD", "002", "1", "SCT",
    (p.bic ?? "").trim(),
    p.name.trim().slice(0, 70),
    normalizeIban(p.iban),
    `EUR${amount.toFixed(2)}`,
    "", "",
    p.reference.trim().slice(0, 140),
  ].join("\n");
}
