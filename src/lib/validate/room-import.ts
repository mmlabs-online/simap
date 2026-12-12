import type { CsvRecord } from "@/lib/csv/parse";
import {
  ROOM_IMPORT_COLUMNS,
  type RoomImportColumn,
  type RoomImportCreateRow,
  type RoomImportIssue,
  type RoomImportOutcome,
  type RoomImportRow,
} from "@/lib/rooms/import";
import { validateRoomCreate } from "./room";
import { validateSeatAdd } from "./seat";

/** Pure row validator for the room CSV import (ROO-04). Dry run and confirm both call these two phases. */

export type RoomImportHeader = { index: Record<RoomImportColumn, number>; width: number };

/** Case-insensitive, trimmed, any order, blank header cells ignored. Missing, unknown or repeated column = null. */
export function mapRoomImportHeader(header: readonly string[]): RoomImportHeader | null {
  const index = {} as Record<RoomImportColumn, number>;
  for (let i = 0; i < header.length; i++) {
    const name = header[i]!.trim().toLowerCase();
    if (name === "") continue;
    if (!(ROOM_IMPORT_COLUMNS as readonly string[]).includes(name)) return null;
    if (name in index) return null;
    index[name as RoomImportColumn] = i;
  }
  if (ROOM_IMPORT_COLUMNS.some((c) => !(c in index))) return null;
  return { index, width: header.length };
}

export type RoomImportFacts = { taken: ReadonlySet<string> };

export type NormalizedRoomImport = {
  rows: RoomImportRow[];
  errors: RoomImportIssue[];
  /** Distinct valid room codes, for the database lookup. */
  keys: string[];
  /** Seats of the rows with no phase 1 error. */
  seatTotal: number;
};

const FORMULA_GUARDED = /^'[=+\-@\t\r]/;
/** The export writes a leading `'` before `= + - @`; a re-imported file gets it removed. Other `'` stay. */
const unguard = (s: string): string => (FORMULA_GUARDED.test(s) ? s.slice(1) : s);

/** Placeholders that pass the room validator, so one field at a time can be checked with its own rules (ROO-01). */
const OK = { code: "X", name: "X", floor: null } as const;

/** Phase 1: format checks only. Every field of a row is checked, so a row reports all its errors. */
export function normalizeRoomImportRows(
  records: readonly CsvRecord[],
  header: RoomImportHeader,
): NormalizedRoomImport {
  const rows: RoomImportRow[] = [];
  const errors: RoomImportIssue[] = [];
  const seen = new Set<string>();
  let seatTotal = 0;
  for (const rec of records) {
    const row = rec.row;
    const before = errors.length;
    if (rec.cells.slice(header.width).some((c) => c.trim() !== "")) {
      errors.push({ row, column: null, code: "bad_columns" });
    }
    const cell = (c: RoomImportColumn): string => unguard(rec.cells[header.index[c]] ?? "");
    const err = (column: RoomImportColumn, raw: string) =>
      errors.push({ row, column, code: raw.trim() === "" ? "required" : "invalid" });

    const rawCode = cell("code");
    const c = validateRoomCreate({ ...OK, code: rawCode });
    const code = c.ok ? c.value.code : null;
    if (code === null) err("code", rawCode);

    const rawName = cell("name");
    const n = validateRoomCreate({ ...OK, name: rawName });
    const name = n.ok ? n.value.name : null;
    if (name === null) err("name", rawName);

    const f = validateRoomCreate({ ...OK, floor: cell("floor") });
    const floor = f.ok ? f.value.floor : null;
    if (!f.ok) errors.push({ row, column: "floor", code: "invalid" });

    const rawSeats = cell("seats").trim();
    let seats: number | null = null;
    if (/^\d+$/.test(rawSeats)) {
      const count = Number(rawSeats);
      if (count === 0 || validateSeatAdd({ count }).ok) seats = count;
    }
    if (seats === null) err("seats", rawSeats);

    if (code !== null) {
      if (seen.has(code)) errors.push({ row, column: "code", code: "code_repeated" });
      else seen.add(code);
    }
    rows.push({ row, code, name, floor, seats });
    if (errors.length === before && seats !== null) seatTotal += seats;
  }
  return { rows, errors, keys: [...seen], seatTotal };
}

const colOrder = (c: RoomImportColumn | null): number =>
  c === null ? -1 : ROOM_IMPORT_COLUMNS.indexOf(c);

/** Phase 2: codes already in the org; builds the report and the final rows to write (only when there are no errors). */
export function finalizeRoomImportRows(
  phase1: NormalizedRoomImport,
  facts: RoomImportFacts,
): RoomImportOutcome {
  const errors = [...phase1.errors];
  for (const r of phase1.rows) {
    if (r.code !== null && facts.taken.has(r.code)) {
      errors.push({ row: r.row, column: "code", code: "code_taken" });
    }
  }
  errors.sort((a, b) => a.row - b.row || colOrder(a.column) - colOrder(b.column));
  const errorRows = new Set(errors.map((e) => e.row));
  const valid: RoomImportCreateRow[] = [];
  for (const r of phase1.rows) {
    if (errorRows.has(r.row)) continue;
    // an error-free row has all four; the guard keeps a future change from writing null
    if (r.code === null || r.name === null || r.seats === null) continue;
    valid.push({ row: r.row, code: r.code, name: r.name, floor: r.floor, seats: r.seats });
  }
  return {
    report: {
      okToImport: errors.length === 0,
      rows: phase1.rows.length,
      errors,
      summary: { rooms: valid.length, seats: valid.reduce((s, r) => s + r.seats, 0) },
    },
    rows: errors.length === 0 ? valid : [],
  };
}
