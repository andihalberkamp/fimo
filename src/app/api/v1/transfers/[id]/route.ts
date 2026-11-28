import { revalidatePath } from "next/cache";
import { ApiError, apiRoute, readJson, requireUuid } from "@/lib/api";
import { buildEpc } from "@/lib/epc";
import { getTransfer, setTransferStatus, type Transfer } from "@/lib/transfers";

type P = { id: string };

async function load(id: string) {
  const t = await getTransfer(requireUuid(id));
  if (!t) throw new ApiError(404, "Not found.");
  return t;
}

// The GiroCode (EPC QR) payload; the app renders it as a QR code to scan in the banking app.
const withGiroCode = (t: Transfer) => ({
  ...t,
  giroCode: buildEpc({ name: t.recipientName, iban: t.recipientIban, bic: t.recipientBic, amount: t.amountCents / 100, reference: t.reference }),
});

export const GET = apiRoute<P>("transfer", async (_req, { params }) => ({ transfer: withGiroCode(await load(params.id)) }));

// PATCH { status: "done" | "cancelled" | "scheduled" }. "done" also marks the linked invoice as paid.
export const PATCH = apiRoute<P>("transfer", async (req, { params }) => {
  const { id } = await load(params.id);
  const { status } = await readJson(req);
  if (status !== "done" && status !== "cancelled" && status !== "scheduled") throw new ApiError(400, "Unknown status.");
  await setTransferStatus(id, status);
  revalidatePath("/"); revalidatePath("/transfers"); revalidatePath(`/transfers/${id}`); revalidatePath("/invoices");
  return { transfer: withGiroCode(await load(id)) };
});
