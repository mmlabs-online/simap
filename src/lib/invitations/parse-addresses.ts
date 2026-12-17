import { normalizeInviteEmail } from "@/lib/validate/invitation";

/** At most this many unique valid addresses per batch (OQ-307). */
export const BULK_MAX = 200;
/** Cheap-parsing guards: more tokens or characters than this are refused outright. */
export const BULK_MAX_TOKENS = 1000;
export const BULK_INPUT_MAX_CHARS = 60_000;

export type ParsedRow = {
  /** The token as typed (not logged anywhere). */
  raw: string;
  /** Trimmed and lowercased; null for an invalid row. */
  email: string | null;
  status: "valid" | "invalid" | "duplicate";
};

export type ParsedAddresses = { rows: ParsedRow[]; validCount: number; tooMany: boolean };

const QUOTED = /"[^"]*"/g;
const BRACKET = /<[^<>]*>/;

function tokensOf(text: string): string[] {
  const out: string[] = [];
  for (const entry of text.replace(QUOTED, " ").split(/[,;\n]/)) {
    if (!BRACKET.test(entry)) {
      for (const p of entry.split(/\s+/)) if (p !== "") out.push(p);
      continue;
    }
    for (const piece of entry.split(/(<[^<>]*>)/)) {
      if (piece.startsWith("<") && piece.endsWith(">")) {
        const inner = piece.slice(1, -1).trim();
        if (inner !== "") out.push(inner);
      } else {
        // Words outside the brackets are display-name text unless they look like an address.
        for (const w of piece.split(/\s+/)) if (w.includes("@")) out.push(w);
      }
    }
  }
  return out;
}

/**
 * Splits pasted text on commas, semicolons, spaces and new lines; `Name <a@b.c>` keeps only the address
 * (a bare address next to a `<...>` is kept too; other words outside the brackets are display name).
 * Case-folded and de-duplicated (the first occurrence wins). Pure: no I/O, never logs.
 */
export function parseAddresses(text: string): ParsedAddresses {
  if (text.length > BULK_INPUT_MAX_CHARS) return { rows: [], validCount: 0, tooMany: true };
  const tokens = tokensOf(text.replace(/\r/g, "\n"));
  const over = tokens.length > BULK_MAX_TOKENS;
  const seen = new Set<string>();
  const rows: ParsedRow[] = [];
  let validCount = 0;
  for (const raw of over ? tokens.slice(0, BULK_MAX_TOKENS) : tokens) {
    const email = normalizeInviteEmail(raw);
    if (email === null) rows.push({ raw, email: null, status: "invalid" });
    else if (seen.has(email)) rows.push({ raw, email, status: "duplicate" });
    else {
      seen.add(email);
      validCount += 1;
      rows.push({ raw, email, status: "valid" });
    }
  }
  return { rows, validCount, tooMany: over || validCount > BULK_MAX };
}
