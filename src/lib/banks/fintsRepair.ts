// Some banks put an unescaped apostrophe (the FinTS segment terminator) into free text such as an
// account name or a notice, or append whitespace after the last segment. lib-fints then splits the
// reply into a fragment without a segment header and fails with "Not all mandatory values are present
// in 'segHeader'". This pre-pass escapes every apostrophe that is not followed by a segment header.
// Binary blocks (@len@...) are copied as they are, except a block that itself holds segments (the
// encrypted HNVSD envelope), which is repaired the same way and gets its new length.

const segmentStart = /^[A-Z][A-Z0-9]{2,5}:\d{1,3}:\d{1,3}[+:']/;

export function repairFintsText(text: string): string {
  let out = "";
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === "?" && i + 1 < text.length) { out += text.slice(i, i + 2); i += 2; continue; }
    if (c === "@") {
      const end = text.indexOf("@", i + 1);
      const size = end > i ? Number(text.slice(i + 1, end)) : NaN;
      if (Number.isInteger(size) && size > 0 && /^\d+$/.test(text.slice(i + 1, end))) {
        const block = text.slice(end + 1, end + 1 + size);
        const fixed = segmentStart.test(block) ? repairFintsText(block) : block;
        out += `@${fixed.length}@${fixed}`;
        i = end + 1 + size;
        continue;
      }
    }
    if (c === "'") {
      const rest = text.slice(i + 1);
      if (rest.trim() === "") { out += "'"; break; } // drop trailing whitespace after the last segment
      out += segmentStart.test(rest) ? "'" : "?'";
      i++;
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

// ---- Diagnostics without account data ----
// One line per segment: its header (e.g. "HIUPD:5:6:3", never private) and length. A fragment
// without a valid header is shown only as a character mask ("Aaaa 9999") so names, IBANs and
// amounts never leave the server. The encrypted envelope (HNVSD) is outlined segment by segment.

const mask = (s: string) => s.replace(/[A-ZÄÖÜ]/g, "A").replace(/[a-zäöüß]/g, "a").replace(/\d/g, "9").replace(/[^Aa9+:?@'. -]/g, "*");

function splitSegments(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "?") { i++; continue; }
    if (c === "@") {
      const end = text.indexOf("@", i + 1);
      const digits = end > i ? text.slice(i + 1, end) : "";
      if (/^\d+$/.test(digits) && Number(digits) > 0) { i = end + Number(digits); continue; }
    }
    if (c === "'") { out.push(text.slice(start, i)); start = i + 1; }
  }
  if (start < text.length) out.push(text.slice(start));
  return out;
}

export function outlineFintsText(text: string, depth = 0): string[] {
  const rows: string[] = [];
  const indent = "  ".repeat(depth);
  for (const seg of splitSegments(text)) {
    if (!seg.trim()) { if (seg.length) rows.push(`${indent}‹whitespace, ${seg.length} chars›`); continue; }
    const header = /^[A-Z][A-Z0-9]{2,5}:\d{1,3}:\d{1,3}(:\d{1,3})?(?=[+']|$)/.exec(seg)?.[0];
    if (!header) { rows.push(`${indent}‹NO HEADER› "${mask(seg.slice(0, 32))}" (${seg.length} chars)`); continue; }
    rows.push(`${indent}${header} (${seg.length} chars)`);
    if (header.startsWith("HNVSD:")) {
      const m = /^HNVSD:\d+:\d+\+@(\d+)@/.exec(seg);
      if (m) rows.push(...outlineFintsText(seg.slice(m[0].length, m[0].length + Number(m[1])), depth + 1));
    }
  }
  return rows;
}

// A FinTS reply always starts with the message header HNHBK. Anything else is the bank's web server
// talking (an error or maintenance text), which lib-fints has base64-decoded into garbage. Encoding
// it back recovers what the server sent, minus spaces and punctuation. Only short replies are shown:
// those are status texts, never account data.
export class NotFintsReplyError extends Error {
  constructor(readonly serverText: string | null, readonly bytes: number, readonly status?: number) {
    const http = status ? `HTTP ${status}, ` : "";
    super(serverText
      ? `The bank's server did not answer with a FinTS message but with "${serverText}"${status ? ` (HTTP ${status})` : ""}. Its FinTS service is probably unavailable or rejected the request; try again later.`
      : `The bank's server did not answer with a FinTS message (${http}${bytes} bytes). Its FinTS service is probably unavailable or rejected the request; try again later.`);
    this.name = "NotFintsReplyError";
  }
}

// The bank's web server or firewall answered with a page instead of FinTS (lib-fints would base64-
// decode it into garbage). Its visible text is a short status note ("Request Failed ... support ID"):
// tags are stripped and it is cut to 300 characters.
export function serverPageError(status: number, body: string): NotFintsReplyError {
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(body)?.[1] ?? "";
  const text = body
    .replace(/<(script|style|title)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, " ").trim();
  const shown = [title.trim(), text].filter(Boolean).join(": ").slice(0, 300) || null;
  return new NotFintsReplyError(shown, Buffer.byteLength(body), status);
}

export const looksLikeBase64 = (body: string) => /^[A-Za-z0-9+/=\r\n]+$/.test(body.trim());

export function checkFintsReply(text: string): void {
  if (/^\s*HNHBK:/.test(text)) return;
  const raw = Buffer.from(text, "latin1");
  // When the byte count is not a multiple of 3, the last character's bits were cut off: drop it.
  const b64 = raw.toString("base64").replace(/=+$/, "");
  const shown = raw.length % 3 ? `${b64.slice(0, -1)}…` : b64;
  throw new NotFintsReplyError(raw.length <= 200 ? shown : null, raw.length);
}

// Where in lib-fints an error was thrown: "segment.js:12 < message.js:98 < dialog.js:235".
export function libraryTrace(e: unknown): string {
  const stack = e instanceof Error ? e.stack ?? "" : "";
  return [...stack.matchAll(/lib-fints[\\/]dist[\\/](.+?\.js):(\d+)/g)].slice(0, 5).map((m) => `${m[1]}:${m[2]}`).join(" < ");
}
