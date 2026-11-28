import { sql } from "../db";
import { extractInvoice, extractionConfigured, type ExtractedInvoice, type ExtractionInput } from "../extract";
import { attachFile, createInvoice } from "../invoices";
import { eurCents } from "../money";
import { notify } from "../notify";
import { accessToken, attachments, listMessagesSince, messageText, type GraphMessage } from "./graph";

// Searches the connected mailbox for invoices and imports them for review.
// Amazon order mails rarely carry a PDF, so their text is read instead (Amazon has no public API for private orders).

const invoiceWords = /rechnung|invoice|beleg|quittung|receipt|zahlungserinnerung|mahnung|abrechnung|bill\b|faktura|kontoauszug ihrer bestellung/i;
const amazonSender = /@(.+\.)?amazon\.(de|com|co\.uk|fr|it|es|nl)$/i;
const amazonSubject = /bestellung|bestellt|order|rechnung|invoice|zahlung|payment|versandt|shipped/i;
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const INITIAL_LOOKBACK_DAYS = 30;
const MAX_EXTRACTIONS_PER_RUN = 20; // bounds API cost and run time per sync

export type Candidate = { kind: "attachment" | "amazon"; message: GraphMessage };

export function classifyMessage(m: GraphMessage): Candidate["kind"] | null {
  const from = m.from?.emailAddress?.address ?? "";
  const text = `${m.subject ?? ""} ${m.bodyPreview ?? ""}`;
  if (amazonSender.test(from) && amazonSubject.test(m.subject ?? "")) return m.hasAttachments ? "attachment" : "amazon";
  if (m.hasAttachments && invoiceWords.test(text)) return "attachment";
  return null;
}

const supportedImage = (t: string): t is "image/jpeg" | "image/png" | "image/webp" | "image/gif" =>
  ["image/jpeg", "image/png", "image/webp", "image/gif"].includes(t);

export type SyncResult = { scanned: number; candidates: number; imported: number; skipped: number; errors: number };

export async function syncMailbox(budgetMs = 200_000): Promise<SyncResult> {
  const deadline = Date.now() + budgetMs;
  const result: SyncResult = { scanned: 0, candidates: 0, imported: 0, skipped: 0, errors: 0 };
  if (!extractionConfigured()) throw new Error("ANTHROPIC_API_KEY is not configured, so invoices cannot be read.");
  const token = await accessToken();
  if (!token) throw new Error("No mailbox connected.");
  const [acc] = await sql`SELECT last_sync_at FROM mail_accounts WHERE provider = 'microsoft'`;
  const since = acc?.last_sync_at ? new Date(new Date(acc.last_sync_at).getTime() - 3600_000) // overlap; dedupe by ID
    : new Date(Date.now() - INITIAL_LOOKBACK_DAYS * 864e5);
  const started = new Date();

  const messages = await listMessagesSince(token, since);
  result.scanned = messages.length;
  const candidates = messages.flatMap((m) => {
    const kind = classifyMessage(m);
    return kind ? [{ kind, message: m }] : [];
  });
  result.candidates = candidates.length;

  const known = new Set([
    ...(await sql`SELECT external_id FROM invoices WHERE external_id LIKE 'ms:%'`),
    ...(await sql`SELECT external_id FROM mail_seen`),
  ].map((r) => r.external_id as string));
  const imported: { id: string; sender: string; amountCents: number }[] = [];
  let extractions = 0;
  let complete = true;

  for (const c of candidates) {
    const m = c.message;
    const from = m.from?.emailAddress?.address ?? "";
    try {
      const docs: { externalId: string; input: ExtractionInput; file?: { name: string; type: string; data: Buffer } }[] = [];
      if (c.kind === "attachment") {
        for (const a of await attachments(token, m.id)) {
          const externalId = `ms:${m.id}:${a.id}`;
          if (known.has(externalId) || !a.contentBytes || a.size > MAX_ATTACHMENT_BYTES) continue;
          if (a.contentType === "application/pdf" || /\.pdf$/i.test(a.name)) {
            docs.push({ externalId, input: { kind: "pdf", base64: a.contentBytes }, file: { name: a.name, type: "application/pdf", data: Buffer.from(a.contentBytes, "base64") } });
          } else if (supportedImage(a.contentType) && a.size > 20_000) { // skip logos and signatures
            docs.push({ externalId, input: { kind: "image", base64: a.contentBytes, mediaType: a.contentType }, file: { name: a.name, type: a.contentType, data: Buffer.from(a.contentBytes, "base64") } });
          }
        }
      } else if (!known.has(`ms:${m.id}`)) {
        docs.push({ externalId: `ms:${m.id}`, input: { kind: "text", text: await messageText(token, m.id), subject: m.subject ?? "", from } });
      }

      for (const d of docs) {
        if (extractions >= MAX_EXTRACTIONS_PER_RUN || Date.now() > deadline) { complete = false; break; }
        extractions++;
        const x: ExtractedInvoice = await extractInvoice(d.input);
        if (!x.isInvoice || x.amountCents === null || x.amountCents <= 0) {
          // Remember non-invoices too, so they are not sent to the model again.
          await sql`INSERT INTO mail_seen (external_id) VALUES (${d.externalId}) ON CONFLICT DO NOTHING`;
          result.skipped++;
          continue;
        }
        const id = await createInvoice({
          sender: x.sender, amountCents: x.amountCents, iban: x.iban, bic: x.bic, reference: x.reference ?? x.invoiceNumber,
          invoiceNumber: x.invoiceNumber, invoiceDate: x.invoiceDate, due: x.dueDate, category: c.kind === "amazon" ? "Shopping" : x.category,
          source: amazonSender.test(from) ? "amazon" : "email", needsReview: true,
          status: x.alreadyPaid ? "paid" : "open", externalId: d.externalId,
        });
        if (!id) continue;
        if (d.file) {
          await attachFile(id, d.file.name, d.file.type, d.file.data)
            .catch((e) => console.error("Storing the invoice file failed", { error_type: (e as Error).name }));
        }
        imported.push({ id, sender: x.sender, amountCents: x.amountCents });
      }
      if (!complete) break;
    } catch (e) {
      result.errors++;
      console.error("Mail import failed for a message", { error_type: (e as Error).name });
    }
  }

  result.imported = imported.length;
  // Only advance the sync window when every candidate was handled; otherwise the rest is picked up next run.
  await sql`UPDATE mail_accounts SET last_sync_at = ${complete && result.errors === 0 ? started.toISOString() : (acc?.last_sync_at ?? null)},
            last_sync_status = ${`${result.imported} imported, ${result.skipped} skipped, ${result.errors} errors${complete ? "" : ", more pending"}`}
            WHERE provider = 'microsoft'`;

  if (imported.length === 1) {
    const [i] = imported;
    await notify({ kind: "invoice_imported", title: `New invoice: ${i.sender}`, body: `${eurCents(i.amountCents)} imported from your mailbox. Please review it.`, url: `/invoices/${i.id}` });
  } else if (imported.length > 1) {
    const total = imported.reduce((s, i) => s + i.amountCents, 0);
    await notify({ kind: "invoice_imported", title: `${imported.length} new invoices`, body: `${eurCents(total)} in total imported from your mailbox. Please review them.`, url: "/invoices?filter=review" });
  }
  return result;
}
