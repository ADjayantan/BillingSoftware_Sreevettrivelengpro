import { validItemCode } from './stud-code';

export type CodeMention = { code: string; typed: string; at: number };

/** Recognise complete codes in a goods position, never a part of another code, a DC number or a price. */
export function billCodeMentions(text: string): CodeMention[] {
  const mentions = [];
  for (const token of text.matchAll(/[a-z0-9._/|-]+/gi)) {
    const typed = token[0].replace(/\.$/, '');
    const code = typed.toUpperCase();
    if (!validItemCode(code)) continue;
    const before = text.slice(0, token.index);
    const after = text.slice(token.index + typed.length);
    const labelled = /\b(?:item(?:\s+code)?|code|sku)\s*[:#-]?\s*$/i.test(before);
    if (!labelled) {
      if (/\b(?:dc|po|ref|rate|rs|invoice|phone|vehicle|hsn|gst)\s*[:#-]?\s*$/i.test(before)) continue;
      if (/^(?:M\d+|EN8|EN19|SS304|SS316|MS|KG|PCS|PIECES?|SUPPLY|BILL|RS|RATE)$/i.test(code)) continue;
      const beforeCount = /^[\s,:]+(?:\d[\d,]*(?:\.\d+)?|irunooru|irupathainju|paththu|aaru)\s*(?:pieces?|pcs|kg|kilo|nos)\b/i.test(after);
      const standalone = !before.trim() && !after.trim() && /[A-Z]/.test(code) && /\d/.test(code);
      if (!beforeCount && !standalone) continue;
    }
    mentions.push({ code, typed, at: token.index });
  }
  return mentions;
}
