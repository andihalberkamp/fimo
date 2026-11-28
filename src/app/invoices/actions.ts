"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { deleteInvoice, setPaid, updateInvoice } from "@/lib/invoices";
import { parseInvoiceInput } from "@/lib/validate";

// Validates the shared invoice form; throws a user-facing message on invalid input.
export async function parseInvoiceForm(f: FormData) {
  return parseInvoiceInput(f);
}

function refresh(id?: string) {
  revalidatePath("/"); revalidatePath("/invoices");
  if (id) revalidatePath(`/invoices/${id}`);
}

export async function saveInvoice(id: string, _prev: { error?: string } | undefined, f: FormData) {
  try {
    await updateInvoice(id, await parseInvoiceForm(f));
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Saving failed." };
  }
  refresh(id);
  return { error: undefined, saved: true };
}

export async function togglePaid(f: FormData) {
  const id = String(f.get("id"));
  await setPaid(id, f.get("paid") === "true");
  refresh(id);
}

export async function removeInvoice(f: FormData) {
  await deleteInvoice(String(f.get("id")));
  refresh();
  redirect("/invoices");
}
