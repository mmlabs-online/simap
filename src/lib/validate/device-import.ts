import type { CsvRecord } from "@/lib/csv/parse";
import {
  DEVICE_IMPORT_COLUMNS,
  type ImportColumn,
  type ImportCreateRow,
  type ImportErrorCode,
  type ImportIssue,
  type ImportOutcome,
  type ImportRow,
  type ImportWarningCode,
} from "@/lib/devices/import";
import { DEVICE_LIMITS } from "@/lib/devices/types";
import {
  deviceExpiry,
  deviceNote,
  deviceOptText,
  deviceText,
  normalizeMac,
} from "@/lib/validate/device";

/** Pure row validator for the device CSV import (DEV-13). Dry run and confirm both call these two phases. */

export type ImportHeader = { index: Record<ImportColumn, number>; width: number };

/** Case-insensitive, trimmed, any order, blank header cells ignored. Missing, unknown or repeated column = null. */
export function mapImportHeader(header: readonly string[]): ImportHeader | null {
  const index = {} as Record<ImportColumn, number>;
  for (let i = 0; i < header.length; i++) {
    const name = header[i]!.trim().toLowerCase();
    if (name === "") continue;
    if (!(DEVICE_IMPORT_COLUMNS as readonly string[]).includes(name)) return null;
    if (name in index) return null;
    index[name as ImportColumn] = i;
  }
  if (DEVICE_IMPORT_COLUMNS.some((c) => !(c in index))) return null;
  return { index, width: header.length };
}

/** What phase 2 needs from the database. Mac and serial are stored values; `owners` and `catalogTypes` are keyed by the value as typed. */
export type ImportFacts = {
  takenInventory: ReadonlySet<string>;
  takenMac: ReadonlySet<string>;
  takenSerial: ReadonlySet<string>;
  catalogTypes: ReadonlySet<string>;
  owners: ReadonlyMap<string, readonly string[]>;
};

export type ImportKeys = {
  inventory: string[];
  mac: string[];
  serial: string[];
  types: string[];
  emails: string[];
};

export type NormalizedImport = {
  rows: ImportRow[];
  errors: ImportIssue<ImportErrorCode>[];
  warnings: ImportIssue<ImportWarningCode>[];
  keys: ImportKeys;
};

const FORMULA_GUARDED = /^'[=+\-@\t\r]/;
/** The export writes a leading `'` before `= + - @`; a re-imported file gets it removed. Other `'` stay. */
const unguard = (s: string): string => (FORMULA_GUARDED.test(s) ? s.slice(1) : s);

const OPT_MAX = {
  serial: DEVICE_LIMITS.serial,
  manufacturer: DEVICE_LIMITS.manufacturer,
  brand: DEVICE_LIMITS.brand,
} as const;

/** Phase 1: format checks only. `today` is a UTC+7 day. */
export function normalizeImportRows(
  records: readonly CsvRecord[],
  header: ImportHeader,
  today: string,
): NormalizedImport {
  const rows: ImportRow[] = [];
  const errors: ImportIssue<ImportErrorCode>[] = [];
  const warnings: ImportIssue<ImportWarningCode>[] = [];
  for (const rec of records) {
    const row = rec.row;
    if (rec.cells.slice(header.width).some((c) => c.trim() !== "")) {
      errors.push({ row, column: null, code: "bad_columns" });
    }
    const cell = (c: ImportColumn): string => unguard(rec.cells[header.index[c]] ?? "");
    const err = (column: ImportColumn, code: ImportErrorCode) => errors.push({ row, column, code });
    const warn = (column: ImportColumn, code: ImportWarningCode) =>
      warnings.push({ row, column, code });
    const required = (column: ImportColumn, max: number): string | null => {
      const raw = cell(column);
      const v = deviceText(raw, max);
      if (v === null) err(column, raw.trim() === "" ? "required" : "invalid");
      return v;
    };
    const optional = (column: ImportColumn, v: string | null | undefined): string | null => {
      if (v === undefined) {
        warn(column, "invalid");
        return null;
      }
      return v;
    };
    const name = required("name", DEVICE_LIMITS.name);
    const type = required("type", DEVICE_LIMITS.type);
    const inventoryNumber = required("inventory_no", DEVICE_LIMITS.inventoryNumber);
    const mac = optional("mac", normalizeMac(cell("mac")));
    const serial = optional("serial", deviceOptText(cell("serial"), OPT_MAX.serial));
    const manufacturer = optional(
      "manufacturer",
      deviceOptText(cell("manufacturer"), OPT_MAX.manufacturer),
    );
    const brand = optional("brand", deviceOptText(cell("brand"), OPT_MAX.brand));
    const expiresOn = optional("expiry_date", deviceExpiry(cell("expiry_date").trim(), today));
    const note = optional("note", deviceNote(cell("note"), DEVICE_LIMITS.note));
    const email = cell("owner_email").trim();
    rows.push({
      row,
      name,
      type,
      inventoryNumber,
      mac,
      serial,
      manufacturer,
      brand,
      ownerEmail: email === "" ? null : email,
      expiresOn,
      note,
    });
  }
  const uniq = (v: (string | null)[]): string[] => [...new Set(v.filter((x) => x !== null))];
  return {
    rows,
    errors,
    warnings,
    keys: {
      inventory: uniq(rows.map((r) => r.inventoryNumber)),
      mac: uniq(rows.map((r) => r.mac)),
      serial: uniq(rows.map((r) => r.serial)),
      types: uniq(rows.map((r) => r.type)),
      emails: uniq(rows.map((r) => r.ownerEmail)),
    },
  };
}

const counts = (v: (string | null)[]): Map<string, number> => {
  const m = new Map<string, number>();
  for (const x of v) if (x !== null) m.set(x, (m.get(x) ?? 0) + 1);
  return m;
};

const colOrder = (c: ImportColumn | null): number =>
  c === null ? -1 : DEVICE_IMPORT_COLUMNS.indexOf(c);
const byRowColumn = (a: ImportIssue, b: ImportIssue): number =>
  a.row - b.row || colOrder(a.column) - colOrder(b.column);

/** Phase 2: duplicates (database and in-file), catalog, owner, holding; builds the report and the final rows to write. */
export function finalizeImportRows(phase1: NormalizedImport, facts: ImportFacts): ImportOutcome {
  const errors = [...phase1.errors];
  const warnings = [...phase1.warnings];
  const inFileInv = counts(phase1.rows.map((r) => r.inventoryNumber));
  const inFileMac = counts(phase1.rows.map((r) => r.mac));
  const inFileSerial = counts(phase1.rows.map((r) => r.serial));
  const errorRows = new Set<number>();
  const ownerOf = new Map<number, string>();
  const dupMac = new Set<number>();
  const dupSerial = new Set<number>();

  for (const r of phase1.rows) {
    const { row } = r;
    if (r.inventoryNumber !== null) {
      if ((inFileInv.get(r.inventoryNumber) ?? 0) > 1) {
        errors.push({ row, column: "inventory_no", code: "inventory_repeated" });
      } else if (facts.takenInventory.has(r.inventoryNumber)) {
        errors.push({ row, column: "inventory_no", code: "inventory_taken" });
      }
    }
    if (r.mac !== null && ((inFileMac.get(r.mac) ?? 0) > 1 || facts.takenMac.has(r.mac))) {
      warnings.push({ row, column: "mac", code: "duplicate" });
      dupMac.add(row);
    }
    if (
      r.serial !== null &&
      ((inFileSerial.get(r.serial) ?? 0) > 1 || facts.takenSerial.has(r.serial))
    ) {
      warnings.push({ row, column: "serial", code: "duplicate" });
      dupSerial.add(row);
    }
    if (r.type !== null && !facts.catalogTypes.has(r.type)) {
      warnings.push({ row, column: "type", code: "type_not_in_catalog" });
    }
    let hasOwner = false;
    if (r.ownerEmail !== null) {
      const ids = facts.owners.get(r.ownerEmail) ?? [];
      if (ids.length === 1) {
        hasOwner = true;
        ownerOf.set(row, ids[0]!);
      } else {
        warnings.push({
          row,
          column: "owner_email",
          code: ids.length === 0 ? "owner_not_found" : "owner_ambiguous",
        });
      }
    }
    if (!hasOwner) {
      if (r.expiresOn !== null) warnings.push({ row, column: "expiry_date", code: "no_owner" });
      if (r.note !== null) warnings.push({ row, column: "note", code: "no_owner" });
    }
  }
  for (const e of errors) errorRows.add(e.row);
  const rows: ImportCreateRow[] = [];
  for (const r of phase1.rows) {
    if (errorRows.has(r.row)) continue;
    // an error-free row has all three; the guard keeps a future change from writing null
    if (r.name === null || r.type === null || r.inventoryNumber === null) continue;
    const ownerId = ownerOf.get(r.row) ?? null;
    rows.push({
      row: r.row,
      name: r.name,
      type: r.type,
      inventoryNumber: r.inventoryNumber,
      mac: dupMac.has(r.row) ? null : r.mac,
      serial: dupSerial.has(r.row) ? null : r.serial,
      manufacturer: r.manufacturer,
      brand: r.brand,
      ownerId,
      expiresOn: ownerId === null ? null : r.expiresOn,
      note: ownerId === null ? null : r.note,
    });
  }
  const assign = rows.filter((r) => r.ownerId !== null).length;
  errors.sort(byRowColumn);
  warnings.sort(byRowColumn);
  return {
    report: {
      okToImport: errors.length === 0,
      rows: phase1.rows.length,
      errors,
      warnings,
      summary: { create: rows.length, assign, inventory: rows.length - assign },
    },
    rows,
  };
}
