/** Shared CSV parser (RFC 4180): pure code, used by the device import (DEV-13) and the room import (ROO-04). */

export type CsvRecord = {
  /** Spreadsheet row number: the first record of the file is row 1; blank lines count, quoted newlines do not. */
  row: number;
  cells: string[];
};

export type CsvParseCode = "bad_csv" | "too_many_rows" | "no_rows";

export type CsvParsed =
  | { ok: true; header: string[]; records: CsvRecord[] }
  | { ok: false; code: CsvParseCode };

/** UTF-8 only; a leading BOM is dropped. Invalid UTF-8 is `not_csv`. */
export function decodeCsv(
  bytes: Uint8Array,
): { ok: true; text: string } | { ok: false; code: "not_csv" } {
  try {
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
    return { ok: true, text };
  } catch {
    return { ok: false, code: "not_csv" };
  }
}

/**
 * The first non-blank record is the header, the rest are data records (blank lines are skipped). Stops as soon as
 * there are more than `maxRows` data records. Commas inside quotes, `""`, and quoted CR/LF are handled; CRLF, LF and
 * CR end a record. A quote inside an unquoted cell is kept literally.
 */
export function parseCsv(text: string, opts: { maxRows: number }): CsvParsed {
  let header: string[] | null = null;
  const records: CsvRecord[] = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  let inQuotes = false;
  let afterQuote = false;
  let row = 0;

  const endCell = () => {
    cells.push(cell);
    cell = "";
    quoted = false;
    afterQuote = false;
  };
  /** Returns false when the row cap is passed. */
  const endRecord = (): boolean => {
    endCell();
    row += 1;
    const blank = cells.length === 1 && cells[0] === "";
    if (!blank) {
      if (header === null) header = cells;
      else {
        records.push({ row, cells });
        if (records.length > opts.maxRows) return false;
      }
    }
    cells = [];
    return true;
  };

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else {
        inQuotes = false;
        afterQuote = true;
      }
      continue;
    }
    if (afterQuote && c !== "," && c !== "\r" && c !== "\n") return { ok: false, code: "bad_csv" };
    if (c === '"' && cell === "" && !quoted) {
      inQuotes = true;
      quoted = true;
    } else if (c === ",") endCell();
    else if (c === "\r" || c === "\n") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      if (!endRecord()) return { ok: false, code: "too_many_rows" };
    } else cell += c;
  }
  if (inQuotes) return { ok: false, code: "bad_csv" };
  if (cell !== "" || quoted || cells.length > 0) {
    if (!endRecord()) return { ok: false, code: "too_many_rows" };
  }
  if (header === null || records.length === 0) return { ok: false, code: "no_rows" };
  return { ok: true, header, records };
}
