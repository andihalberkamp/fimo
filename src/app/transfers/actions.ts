"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isValidIban, normalizeIban } from "@/lib/epc";
import { parseAmountToCents } from "@/lib/money";
import { createTransfer, runTriggers, setTransferStatus } from "@/lib/transfers";

type State = { error?: string } | undefined;
const str = (f: FormData, k: string, max = 140) => String(f.get(k) ?? "").trim().slice(0, max);

export async function newTransfer(_prev: State, f: FormData): Promise<State> {
  let id: string;
  try {
    const bank = str(f, "bank");
    if (bank !== "postbank" && bank !== "unicredit") throw new Error("Choose the bank to pay from.");
    const recipientName = str(f, "recipientName", 70);
    if (!recipientName) throw new Error("Enter the recipient.");
    const recipientIban = normalizeIban(str(f, "recipientIban", 50));
    if (!isValidIban(recipientIban)) throw new Error("The recipient IBAN is not valid.");
    const amountCents = parseAmountToCents(str(f, "amount"));
    if (!amountCents || amountCents <= 0) throw new Error("Enter a valid amount.");
    const triggerType = f.get("triggerType") === "balance" ? "balance" : "date";
    const executeOn = str(f, "executeOn");
    if (triggerType === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(executeOn)) throw new Error("Choose the execution date.");
    const threshold = parseAmountToCents(str(f, "threshold"));
    if (triggerType === "balance" && (threshold === null || threshold < amountCents)) {
      throw new Error("The balance threshold must be at least the transfer amount.");
    }
    const invoiceId = str(f, "invoiceId");
    id = await createTransfer({
      invoiceId: /^[0-9a-f-]{36}$/i.test(invoiceId) ? invoiceId : null,
      bank, fromIban: str(f, "fromIban", 50) || null, recipientName, recipientIban,
      recipientBic: str(f, "recipientBic", 11).replace(/\s/g, "").toUpperCase() || null,
      amountCents, reference: str(f, "reference"), triggerType,
      executeOn: triggerType === "date" ? executeOn : null, balanceThresholdCents: triggerType === "balance" ? threshold : null,
    });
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
