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
