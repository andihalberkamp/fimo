import { ApiError, apiRoute } from "@/lib/api";
import { extractInvoice, extractionConfigured } from "@/lib/extract";
import { readUpload } from "@/lib/upload";

export const maxDuration = 60;

// POST multipart { file }: reads a photo or PDF with Claude and returns the fields for review. Nothing is saved.
export const POST = apiRoute("extract", async (req) => {
  if (!extractionConfigured()) throw new ApiError(503, "Automatic reading is not configured on the server. Enter the invoice manually.");
  const upload = await readUpload(await req.formData());
  if (!upload) throw new ApiError(400, "No file received.");
  const base64 = upload.data.toString("base64");
  try {
    return await extractInvoice(upload.type === "application/pdf"
      ? { kind: "pdf", base64 } : { kind: "image", base64, mediaType: upload.type });
  } catch (e) {
    console.error("Invoice extraction failed", { error_type: (e as Error).name });
    const message = e instanceof Error && /^(The document|The invoice)/.test(e.message)
      ? e.message : "The invoice could not be read. Enter it manually.";
    throw new ApiError(422, message);
  }
});
