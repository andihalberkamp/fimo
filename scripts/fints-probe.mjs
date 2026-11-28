// Anonymous FinTS probe: synchronizes without login name or PIN, so it cannot count as a failed
// login. Shows whether the bank accepts FINTS_PRODUCT_ID and which TAN methods it supports.
// Prints only bank answers and bank parameters, never the URL, product ID or credentials.
// Usage: npm run fints:probe -- postbank|unicredit
import { FinTSClient, FinTSConfig } from "lib-fints";

const bank = (process.argv[2] ?? "").toLowerCase();
if (bank !== "postbank" && bank !== "unicredit") {
  console.error("Usage: npm run fints:probe -- postbank|unicredit");
  process.exit(1);
}
const env = (key) => process.env[`${bank.toUpperCase()}_FINTS_${key}`];
if (!process.env.FINTS_PRODUCT_ID || !env("URL") || !env("BLZ")) {
  console.error(`Missing FINTS_PRODUCT_ID, ${bank.toUpperCase()}_FINTS_URL or ${bank.toUpperCase()}_FINTS_BLZ.`);
  process.exit(1);
}
const config = FinTSConfig.forFirstTimeUse(process.env.FINTS_PRODUCT_ID, "0.1.0", env("URL"), env("BLZ"));
try {
  const response = await new FinTSClient(config).synchronize();
  const bpd = response.bankingInformation?.bpd;
  console.log(`Bank: ${bpd?.bankName ?? "unknown"} (BPD version ${bpd?.version ?? "-"}), success: ${response.success}`);
  for (const a of response.bankAnswers) console.log(`  ${String(a.code).padStart(4, "0")}  ${a.text}`);
  for (const m of bpd?.supportedTanMethods ?? []) {
    console.log(`  TAN method ${m.id}: ${m.name}${m.isDecoupled ? " (app approval)" : ""}`);
  }
  console.log(`  Statements: MT940 ${config.isTransactionSupported("HKKAZ")}, CAMT ${config.isTransactionSupported("HKCAZ")}`);
} catch (e) {
  console.error(`Probe failed: ${e instanceof Error ? e.constructor.name : "UnknownError"}`);
  process.exit(1);
}
