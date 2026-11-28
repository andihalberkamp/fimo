import { NextResponse } from "next/server";
import { extractInvoice, extractionConfigured } from "@/lib/extract";
import { readUpload } from "@/lib/upload";

export const maxDuration = 60;

// POST multipart { file }: reads a captured invoice with Claude and returns the fields for review.
export async function POST(req: Request) {
  if (!extractionConfigured()) {
    return NextResponse.json({ error: "Automatic reading is not configured (ANTHROPIC_API_KEY). Enter the invoice manually." }, { status: 503 });
  }
  try {
    const upload = await readUpload(await req.formData());
    if (!upload) return NextResponse.json({ error: "No file received." }, { status: 400 });
    const base64 = upload.data.toString("base64");
    const result = await extractInvoice(upload.type === "application/pdf"
      ? { kind: "pdf", base64 } : { kind: "image", base64, mediaType: upload.type });
    return NextResponse.json(result);
  } catch (e) {
    // The message may come from our own validation; SDK errors are reduced to their class name in the log.
    console.error("Invoice extraction failed", { error_type: (e as Error).name });
    const message = e instanceof Error && /^(Upload|The file|No file|The document|The invoice)/.test(e.message)
      ? e.message : "The invoice could not be read. Enter it manually.";
    return NextResponse.json({ error: message }, { status: 422 });
  }
}
