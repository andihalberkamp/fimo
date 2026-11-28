import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { syncMailbox } from "@/lib/mail/import";

export const maxDuration = 300;

// Manual "search mailbox now" from Settings.
export async function POST() {
  try {
    const result = await syncMailbox(240_000);
    revalidatePath("/"); revalidatePath("/invoices");
    return NextResponse.json(result);
  } catch (e) {
    console.error("Mailbox sync failed", { error_type: (e as Error).name });
    const message = e instanceof Error && /^(No mailbox|ANTHROPIC_API_KEY|Microsoft)/.test(e.message) ? e.message : "The mailbox could not be searched.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
