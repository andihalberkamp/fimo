import { apiRoute, json } from "@/lib/api";
import { handleBankRequest } from "@/lib/bankRequest";

export const maxDuration = 60;

// Same request and response shapes as the web route /api/accounts (see lib/bankRequest.ts).
// The PIN is sent per request and never stored unless savePin is true.
export const POST = apiRoute("accounts/fetch", async (req) => {
  const { status, body } = await handleBankRequest(() => req.json(), "/api/v1/accounts/fetch");
  return json(body, status);
});
