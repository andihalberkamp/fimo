import { FintsAdapter } from "./fints";

export function getAdapter(bank: string) {
  if (bank !== "postbank" && bank !== "unicredit") throw new Error("Unknown bank.");
  const p = bank.toUpperCase();
  const url = process.env[`${p}_FINTS_URL`], user = process.env[`${p}_FINTS_USER`], blz = process.env[`${p}_FINTS_BLZ`];
  const productId = process.env.FINTS_PRODUCT_ID;
  if (!url || !user || !blz) throw new Error(`${bank}: FinTS configuration missing (environment variables).`);
  if (!productId) throw new Error("FINTS_PRODUCT_ID is not configured.");
  return new FintsAdapter({ id: bank, url, user, blz, productId });
}
