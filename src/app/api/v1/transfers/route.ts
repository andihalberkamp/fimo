import { revalidatePath } from "next/cache";
import { apiRoute, readJson } from "@/lib/api";
import { createTransfer, getTransfer, listTransfers, runTriggers } from "@/lib/transfers";
import { parseTransferInput } from "@/lib/validate";

export const GET = apiRoute("transfers", async () => ({ transfers: await listTransfers() }));

// POST JSON: { bank, fromIban?, recipientName, recipientIban, recipientBic?, amountCents, reference?,
//              triggerType: "date"|"balance", executeOn? (YYYY-MM-DD), balanceThresholdCents?, invoiceId? }
export const POST = apiRoute("transfers", async (req) => {
  const id = await createTransfer(parseTransferInput(await readJson(req)));
  await runTriggers(); // fires right away if the date is today or the known balance already suffices
  revalidatePath("/"); revalidatePath("/transfers");
  return Response.json({ transfer: await getTransfer(id) }, { status: 201 });
});
