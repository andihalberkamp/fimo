"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { categories } from "@/lib/categories";
import { isValidIban, normalizeIban } from "@/lib/epc";
import { deleteInvoice, setPaid, updateInvoice } from "@/lib/invoices";
import { parseAmountToCents } from "@/lib/money";

const text = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max) || null;
const date = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "");
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
};

// Validates the shared invoice form; throws a user-facing message on invalid input.
export async function parseInvoiceForm(f: FormData) {
  const sender = text(f, "sender");
  const amountCents = parseAmountToCents(String(f.get("amount") ?? ""));
  if (!sender) throw new Error("Enter the sender.");
  if (amountCents === null || amountCents <= 0) throw new Error("Enter a valid amount.");
  const ibanRaw = text(f, "iban", 50);
  const iban = ibanRaw ? normalizeIban(ibanRaw) : null;
  if (iban && !isValidIban(iban)) throw new Error("The IBAN is not valid.");
  const category = text(f, "category");
  return {
    sender, amountCents, iban, bic: text(f, "bic", 11)?.replace(/\s/g, "").toUpperCase() ?? null,
    reference: text(f, "reference", 140), invoiceNumber: text(f, "invoiceNumber", 100),
    invoiceDate: date(f, "invoiceDate"), due: date(f, "due"),
    category: category && (categories as readonly string[]).includes(category) ? category : null,
  };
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
