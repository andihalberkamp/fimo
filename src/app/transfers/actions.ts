"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createTransfer, runTriggers, setTransferStatus } from "@/lib/transfers";
import { parseTransferInput } from "@/lib/validate";

type State = { error?: string } | undefined;

export async function newTransfer(_prev: State, f: FormData): Promise<State> {
  let id: string;
  try {
    id = await createTransfer(parseTransferInput(f));
    await runTriggers(); // fires right away if the date is today or the known balance already suffices
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Saving failed." };
  }
  revalidatePath("/"); revalidatePath("/transfers");
  redirect(`/transfers/${id}`);
}

export async function changeStatus(f: FormData) {
  const id = String(f.get("id"));
  const status = String(f.get("status"));
  if (status !== "done" && status !== "cancelled" && status !== "scheduled") return;
  await setTransferStatus(id, status);
  revalidatePath("/"); revalidatePath("/transfers"); revalidatePath(`/transfers/${id}`); revalidatePath("/invoices");
}
