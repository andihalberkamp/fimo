import { FintsAdapter } from "./fints";

export function getAdapter(bank: string) {
  if (bank !== "postbank" && bank !== "unicredit") throw new Error("Unknown bank.");
  const p = bank.toUpperCase();
  const url = process.env[`${p}_FINTS_URL`], user = process.env[`${p}_FINTS_USER`], blz = process.env[`${p}_FINTS_BLZ`];
  if (!url || !user || !blz) throw new Error(`${bank}: FinTS configuration missing (environment variables).`);
  return new FintsAdapter({ id: bank, url, user, blz });
}
