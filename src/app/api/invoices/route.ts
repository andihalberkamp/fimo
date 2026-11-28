import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { parseInvoiceForm } from "@/app/invoices/actions";
import { attachFile, createInvoice } from "@/lib/invoices";
import { readUpload } from "@/lib/upload";

// POST multipart: invoice fields (reviewed by the user) plus the optional original document.
export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const fields = await parseInvoiceForm(form);
    const upload = await readUpload(form);
    const source = form.get("source") === "photo" ? "photo" : "manual";
    const id = await createInvoice({ ...fields, source, needsReview: false });
    if (!id) throw new Error("The invoice could not be saved.");
    if (upload) await attachFile(id, upload.name, upload.type, upload.data);
    revalidatePath("/"); revalidatePath("/invoices");
    return NextResponse.json({ id });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Saving failed.";
    console.error("Saving an invoice failed", { error_type: (e as Error).name });
    return NextResponse.json({ error: /^(Enter|The )/.test(message) ? message : "Saving failed." }, { status: 400 });
  }
}
