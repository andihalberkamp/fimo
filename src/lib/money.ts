// Formatting and parsing helpers shared by server and client components.

export const eur = (n: number, currency = "EUR") =>
  n.toLocaleString("de-DE", { style: "currency", currency });

export const eurCents = (cents: number, currency = "EUR") => eur(cents / 100, currency);

// Accepts "1.234,56", "1234.56", "1234,5" and "1,234.56"; returns cents or null.
export function parseAmountToCents(raw: string): number | null {
  let s = raw.trim().replace(/[€\s]/g, "");
  if (!s) return null;
  // "1.234" (German) and "1,234" (English) without decimals are thousands separators.
  if (/^-?\d{1,3}([.,]\d{3})+$/.test(s) && !(s.includes(",") && s.includes("."))) s = s.replace(/[.,]/g, "");
  const lastComma = s.lastIndexOf(","), lastDot = s.lastIndexOf(".");
  if (lastComma > lastDot) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,/g, "");
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

export const isoDay = (d: Date) => d.toISOString().slice(0, 10);

export const formatDate = (iso: string | null | undefined) =>
  iso ? new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString("de-DE", { day: "2-digit", month: "short", year: "numeric" }) : "–";
