import { ApiError, apiRoute, requireUuid } from "@/lib/api";
import { getFile } from "@/lib/invoices";

export const GET = apiRoute<{ id: string }>("invoice-file", async (_req, { params }) => {
  const file = await getFile(requireUuid(params.id));
  if (!file) throw new ApiError(404, "No document stored for this invoice.");
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.mimeType, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store",
      "Content-Disposition": `inline; filename="${encodeURIComponent(file.filename)}"`,
    },
  });
});
