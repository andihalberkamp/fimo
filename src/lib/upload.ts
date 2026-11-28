// Upload validation shared by the capture endpoints. Vercel limits request bodies to 4.5 MB,
// so the browser downsizes photos before sending them.
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const uploadTypes = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;
export type UploadType = (typeof uploadTypes)[number];

export async function readUpload(form: FormData, field = "file") {
  const file = form.get(field);
  if (!(file instanceof File) || file.size === 0) return null;
  if (!(uploadTypes as readonly string[]).includes(file.type)) throw new Error("Upload a PDF, JPEG, PNG or WebP file.");
  if (file.size > MAX_UPLOAD_BYTES) throw new Error("The file is larger than 4 MB.");
  const data = Buffer.from(await file.arrayBuffer());
  // Check magic bytes so the stored type matches the content.
  const magic = data.subarray(0, 12).toString("latin1");
  const ok = file.type === "application/pdf" ? magic.startsWith("%PDF") :
    file.type === "image/jpeg" ? data[0] === 0xff && data[1] === 0xd8 :
    file.type === "image/png" ? magic.startsWith("\x89PNG") : magic.startsWith("RIFF") && magic.slice(8, 12) === "WEBP";
  if (!ok) throw new Error("The file content does not match its type.");
  return { name: file.name || "invoice", type: file.type as UploadType, data };
}
