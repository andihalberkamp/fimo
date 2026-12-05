import { revalidatePath } from "next/cache";
import { ApiError, apiRoute } from "@/lib/api";
import { syncMailbox } from "@/lib/mail/import";

export const maxDuration = 300;

// Searches the connected mailbox now (same as Settings → Search now on the web).
export const POST = apiRoute("mail/sync", async () => {
  try {
    const result = await syncMailbox(240_000);
    revalidatePath("/"); revalidatePath("/invoices");
    return result;
  } catch (e) {
    const message = e instanceof Error && /^(No mailbox|ANTHROPIC_API_KEY|Microsoft)/.test(e.message) ? e.message : "The mailbox could not be searched.";
    throw new ApiError(502, message);
  }
});
