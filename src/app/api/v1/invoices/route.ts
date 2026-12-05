import { revalidatePath } from "next/cache";
import { ApiError, apiRoute } from "@/lib/api";
import { attachFile, createInvoice, getInvoices } from "@/lib/invoices";
import { readUpload } from "@/lib/upload";
import { parseInvoiceInput } from "@/lib/validate";

const filters = ["all", "open", "review", "paid"] as const;

// GET ?filter=all|open|review|paid
export const GET = apiRoute("invoices", async (req) => {
  const f = new URL(req.url).searchParams.get("filter") ?? "all";
  if (!(filters as readonly string[]).includes(f)) throw new ApiError(400, "Unknown filter.");
  return { invoices: await getInvoices(f as (typeof filters)[number]) };
});

// POST multipart: the reviewed invoice fields (amount as text or amountCents) plus an optional `file`.
export const POST = apiRoute("invoices", async (req) => {
  const form = await req.formData();
  const fields = parseInvoiceInput(form.has("amountCents") && !form.has("amount")
    ? { ...Object.fromEntries(form), amountCents: Number(form.get("amountCents")) } : form);
  const upload = await readUpload(form);
  const source = form.get("source") === "photo" ? "photo" : "manual";
  const id = await createInvoice({ ...fields, source, needsReview: false });
  if (!id) throw new ApiError(500, "The invoice could not be saved.");
  if (upload) await attachFile(id, upload.name, upload.type, upload.data);
  revalidatePath("/"); revalidatePath("/invoices");
  return Response.json({ id }, { status: 201 });
});
