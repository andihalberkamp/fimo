import { apiRoute } from "@/lib/api";
import { latestBalances, listCredentials } from "@/lib/bankData";

// Latest known balances and which banks have a stored PIN for the daily check.
export const GET = apiRoute("accounts", async () => {
  const [balances, credentials] = await Promise.all([latestBalances(), listCredentials()]);
  return { balances, credentials };
});
