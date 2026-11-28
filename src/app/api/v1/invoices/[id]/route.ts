import { revalidatePath } from "next/cache";
import { ApiError, apiRoute, readJson, requireUuid } from "@/lib/api";
import { deleteInvoice, getInvoice, setPaid, updateInvoice } from "@/lib/invoices";
import { parseInvoiceInput } from "@/lib/validate";

type P = { id: string };

async function load(id: string) {
  const invoice = await getInvoice(requireUuid(id));
  if (!invoice) throw new ApiError(404, "Not found.");
  return invoice;
}
function refresh(id: string) {
  revalidatePath("/"); revalidatePath("/invoices"); revalidatePath(`/invoices/${id}`);
}

export const GET = apiRoute<P>("invoice", async (_req, { params }) => ({ invoice: await load(params.id) }));

// PUT: replace all editable fields; this also confirms an imported invoice (clears needsReview).
export const PUT = apiRoute<P>("invoice", async (req, { params }) => {
  const { id } = await load(params.id);
  await updateInvoice(id, parseInvoiceInput(await readJson(req)));
  refresh(id);
  return { invoice: await load(id) };
});

// PATCH { paid: boolean }
export const PATCH = apiRoute<P>("invoice", async (req, { params }) => {
  const { id } = await load(params.id);
  const { paid } = await readJson(req);
  if (typeof paid !== "boolean") throw new ApiError(400, "Expected { paid: boolean }.");
  await setPaid(id, paid);
  refresh(id);
  return { invoice: await load(id) };
});

export const DELETE = apiRoute<P>("invoice", async (_req, { params }) => {
  const { id } = await load(params.id);
  await deleteInvoice(id);
  refresh(id);
  return { ok: true };
});
