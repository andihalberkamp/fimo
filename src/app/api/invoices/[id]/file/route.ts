import { getFile } from "@/lib/invoices";

// Serves the stored invoice document to the signed-in user (the middleware enforces the session).
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const file = await getFile(id);
  if (!file) return new Response("Not found", { status: 404 });
  const safeType = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.mimeType)
    ? file.mimeType : "application/octet-stream";
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": safeType,
      "Content-Disposition": `inline; filename="${file.filename.replace(/[^\w.\- ]/g, "_")}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'",
    },
  });
}
