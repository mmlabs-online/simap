import { describe, expect, it } from "vitest";
import type { CsvRecord } from "@/lib/csv/parse";
import { DEVICE_IMPORT_COLUMNS, type ImportColumn } from "@/lib/devices/import";
import {
  finalizeImportRows,
  mapImportHeader,
  normalizeImportRows,
  type ImportFacts,
} from "./device-import";

const TODAY = "2026-12-03";
const H = mapImportHeader([...DEVICE_IMPORT_COLUMNS])!;

const rec = (
  row: number,
  v: Partial<Record<ImportColumn, string>>,
  extra: string[] = [],
): CsvRecord => ({
  row,
  cells: [...DEVICE_IMPORT_COLUMNS.map((c) => v[c] ?? ""), ...extra],
});
const good = (n: number, v: Partial<Record<ImportColumn, string>> = {}) =>
  rec(n, { name: "Laptop", type: "Laptop", inventory_no: `INV-${n}`, ...v });

const FACTS: ImportFacts = {
  takenInventory: new Set(),
  takenMac: new Set(),
  takenSerial: new Set(),
  catalogTypes: new Set(["Laptop"]),
  owners: new Map(),
};
const run = (records: CsvRecord[], facts: Partial<ImportFacts> = {}) => {
  const p1 = normalizeImportRows(records, H, TODAY);
  const { report, rows } = finalizeImportRows(p1, { ...FACTS, ...facts });
  return { p1, report, rows };
};
const codes = (xs: { row: number; column: string | null; code: string }[]) =>
  xs.map((x) => `${x.row}:${x.column}:${x.code}`);

describe("mapImportHeader", () => {
  it("header: case-insensitive, trimmed, any order; blank header cells ignored; missing, unknown or duplicate column -> bad_header", () => {
    const shuffled = [" NAME ", "", ...[...DEVICE_IMPORT_COLUMNS].slice(1).reverse()];
    const h = mapImportHeader(shuffled);
    expect(h?.index.name).toBe(0);
    expect(h?.index.type).toBe(DEVICE_IMPORT_COLUMNS.length);
    expect(mapImportHeader(DEVICE_IMPORT_COLUMNS.slice(1))).toBeNull();
    expect(mapImportHeader([...DEVICE_IMPORT_COLUMNS, "extra"])).toBeNull();
    expect(mapImportHeader([...DEVICE_IMPORT_COLUMNS, "name"])).toBeNull();
  });
});

describe("row validator", () => {
  it("name/type/inventory_no missing -> required error; control char or over max length -> invalid error", () => {
    const { report } = run([
      rec(2, {}),
      rec(3, { name: "a\u0007b", type: "x".repeat(61), inventory_no: "ok" }),
    ]);
    expect(codes(report.errors)).toEqual([
      "2:name:required",
      "2:type:required",
      "2:inventory_no:required",
      "3:name:invalid",
      "3:type:invalid",
    ]);
    expect(report.okToImport).toBe(false);
  });

  it("inventory_no repeated in the file -> inventory_repeated on every occurrence", () => {
    const { report } = run([
      good(2, { inventory_no: "A" }),
      good(3, { inventory_no: "A" }),
      good(4),
    ]);
    expect(codes(report.errors)).toEqual([
      "2:inventory_no:inventory_repeated",
      "3:inventory_no:inventory_repeated",
    ]);
  });

  it("inventory_no in facts.takenInventory -> inventory_taken", () => {
    const { report } = run([good(2, { inventory_no: "A" })], { takenInventory: new Set(["A"]) });
    expect(codes(report.errors)).toEqual(["2:inventory_no:inventory_taken"]);
  });

  it("mac in any accepted form is normalized; invalid mac -> null + invalid warning", () => {
    const { p1, report } = run([
      good(2, { mac: "00-1A-2B-3C-4D-5E" }),
      good(3, { mac: "001a.2b3c.4d5f" }),
      good(4, { mac: "nope" }),
    ]);
    expect(p1.rows.map((r) => r.mac)).toEqual(["00:1a:2b:3c:4d:5e", "00:1a:2b:3c:4d:5f", null]);
    expect(codes(report.warnings)).toEqual(["4:mac:invalid"]);
    expect(report.okToImport).toBe(true);
  });

  it("mac or serial taken in the org or repeated in the file -> null + duplicate warning, row still imported (D129)", () => {
    const { report, rows } = run(
      [
        good(2, { mac: "00:00:00:00:00:01", serial: "S1" }),
        good(3, { mac: "00:00:00:00:00:02", serial: "S2" }),
        good(4, { mac: "00:00:00:00:00:02", serial: "S3" }),
      ],
      { takenMac: new Set(["00:00:00:00:00:01"]), takenSerial: new Set(["S3"]) },
    );
    expect(codes(report.warnings)).toEqual([
      "2:mac:duplicate",
      "3:mac:duplicate",
      "4:mac:duplicate",
      "4:serial:duplicate",
    ]);
    expect(report.okToImport).toBe(true);
    expect(report.summary.create).toBe(3);
    expect(rows.map((r) => [r.mac, r.serial])).toEqual([
      [null, "S1"],
      [null, "S2"],
      [null, null],
    ]);
  });

  it("manufacturer/brand/serial over max length -> null + invalid warning", () => {
    const long = "x".repeat(101);
    const { p1, report } = run([good(2, { serial: long, manufacturer: long, brand: long })]);
    expect(codes(report.warnings)).toEqual([
      "2:serial:invalid",
      "2:manufacturer:invalid",
      "2:brand:invalid",
    ]);
    expect(p1.rows[0]).toMatchObject({ serial: null, manufacturer: null, brand: null });
  });

  it("type not in facts.catalogTypes -> type_not_in_catalog warning, value kept as typed", () => {
    const { p1, report } = run([good(2, { type: "Gadget" })]);
    expect(codes(report.warnings)).toEqual(["2:type:type_not_in_catalog"]);
    expect(p1.rows[0]!.type).toBe("Gadget");
  });

  it("owner_email matched (case/trim) -> assign; unmatched -> owner_not_found + inventory; two active members -> owner_ambiguous + inventory; empty -> inventory, no warning", () => {
    const { report } = run(
      [
        good(2, { owner_email: " Ann@X.com " }),
        good(3, { owner_email: "nobody@x.com" }),
        good(4, { owner_email: "two@x.com" }),
        good(5),
      ],
      {
        owners: new Map([
          ["Ann@X.com", ["m1"]],
          ["two@x.com", ["m2", "m3"]],
        ]),
      },
    );
    expect(codes(report.warnings)).toEqual([
      "3:owner_email:owner_not_found",
      "4:owner_email:owner_ambiguous",
    ]);
    expect(report.summary).toEqual({ create: 4, assign: 1, inventory: 3 });
  });

  it("expiry_date: valid future day kept; past day or not YYYY-MM-DD -> null + invalid; today (UTC+7) accepted", () => {
    const { p1, report } = run(
      [
        good(2, { expiry_date: "2027-01-01" }),
        good(3, { expiry_date: "2026-12-02" }),
        good(4, { expiry_date: "01/01/2027" }),
        good(5, { expiry_date: TODAY }),
      ],
      { owners: new Map([["o@x.com", ["m"]]]) },
    );
    expect(p1.rows.map((r) => r.expiresOn)).toEqual(["2027-01-01", null, null, TODAY]);
    expect(codes(report.warnings.filter((w) => w.code === "invalid"))).toEqual([
      "3:expiry_date:invalid",
      "4:expiry_date:invalid",
    ]);
  });

  it("expiry_date and note with no owner -> null + no_owner warning; invalid value with no owner -> only the invalid warning", () => {
    const { report } = run([
      good(2, { expiry_date: "2027-01-01", note: "hello" }),
      good(3, { expiry_date: "bad", note: "a\u0007" }),
    ]);
    expect(codes(report.warnings)).toEqual([
      "2:expiry_date:no_owner",
      "2:note:no_owner",
      "3:expiry_date:invalid",
      "3:note:invalid",
    ]);
  });

  it("note keeps line breaks (CRLF -> LF)", () => {
    const { p1 } = run([good(2, { note: "a\r\nb" })]);
    expect(p1.rows[0]!.note).toBe("a\nb");
  });

  it("a leading ' before = + - @ is stripped (export formula guard); a ' before other text is kept", () => {
    const { p1 } = run([good(2, { name: "'=SUM(1)", brand: "'+x", serial: "'abc" })]);
    expect(p1.rows[0]).toMatchObject({ name: "=SUM(1)", brand: "+x", serial: "'abc" });
  });

  it("short rows padded with empty cells; extra non-empty cells -> bad_columns error", () => {
    const short: CsvRecord = { row: 2, cells: ["Laptop"] };
    const extra = rec(3, { name: "n", type: "t", inventory_no: "i" }, ["", "oops"]);
    const { report } = run([short, extra]);
    expect(codes(report.errors)).toEqual([
      "2:type:required",
      "2:inventory_no:required",
      "3:null:bad_columns",
    ]);
  });

  it("summary counts and okToImport; issues sorted by row then column", () => {
    const { report } = run(
      [good(2, { owner_email: "a@x.com", type: "Other" }), rec(3, { name: "n" }), good(4)],
      { owners: new Map([["a@x.com", ["m"]]]) },
    );
    expect(report.rows).toBe(3);
    expect(report.okToImport).toBe(false);
    expect(report.summary).toEqual({ create: 2, assign: 1, inventory: 1 });
    expect(codes(report.errors)).toEqual(["3:type:required", "3:inventory_no:required"]);
    expect(codes(report.warnings)).toEqual(["2:type:type_not_in_catalog"]);
  });
});

describe("final rows", () => {
  const OWNER = "33333333-3333-4333-8333-333333333333";
  const owned = (emails: Record<string, string[]>) => ({ owners: new Map(Object.entries(emails)) });

  it("final rows: rows with any error are excluded; name, type and inventory_no are non-null strings", () => {
    const { rows } = run([good(2), rec(3, {}), good(4, { inventory_no: "INV-5", name: "" })]);
    expect(rows.map((r) => r.row)).toEqual([2]);
    expect(rows[0]).toMatchObject({ name: "Laptop", type: "Laptop", inventoryNumber: "INV-2" });
  });

  it("final rows: D129 duplicate mac/serial (org or file, every occurrence) are null; the row is still created", () => {
    const { rows } = run(
      [
        good(2, { mac: "00:00:00:00:00:01", serial: "S1" }),
        good(3, { mac: "00:00:00:00:00:02", serial: "S2" }),
        good(4, { mac: "00:00:00:00:00:02", serial: "S2" }),
      ],
      { takenMac: new Set(["00:00:00:00:00:01"]) },
    );
    expect(rows.map((r) => [r.mac, r.serial])).toEqual([
      [null, "S1"],
      [null, null],
      [null, null],
    ]);
  });

  it("final rows: matched owner -> ownerId with expiry and note; unmatched, ambiguous or empty -> ownerId null, expiry and note null", () => {
    const extra = { expiry_date: "2027-01-31", note: "n" };
    const { rows } = run(
      [
        good(2, { owner_email: "a@x.com", ...extra }),
        good(3, { owner_email: "none@x.com", ...extra }),
        good(4, { owner_email: "dup@x.com", ...extra }),
        good(5, extra),
      ],
      owned({ "a@x.com": [OWNER], "dup@x.com": [OWNER, "x"] }),
    );
    expect(rows.map((r) => [r.ownerId, r.expiresOn, r.note])).toEqual([
      [OWNER, "2027-01-31", "n"],
      [null, null, null],
      [null, null, null],
      [null, null, null],
    ]);
  });

  it("final rows: invalid optional values are null (mac, serial, manufacturer, brand, expiry_date, note)", () => {
    const long = "x".repeat(101);
    const { rows } = run(
      [
        good(2, {
          mac: "nope",
          serial: long,
          manufacturer: long,
          brand: long,
          owner_email: "a@x.com",
          expiry_date: "not a date",
          note: "x".repeat(2001),
        }),
      ],
      owned({ "a@x.com": [OWNER] }),
    );
    expect(rows[0]).toMatchObject({
      mac: null,
      serial: null,
      manufacturer: null,
      brand: null,
      ownerId: OWNER,
      expiresOn: null,
      note: null,
    });
  });

  it("final rows: values kept as normalized (lower-case mac, note CRLF -> LF, unguarded name, type as typed)", () => {
    const { rows } = run(
      [
        good(2, {
          name: "  Mix Name  ",
          type: "laptop",
          mac: "00-1A-2B-3C-4D-5E",
          owner_email: "a@x.com",
          note: "a\r\nb",
        }),
      ],
      owned({ "a@x.com": [OWNER] }),
    );
    expect(rows[0]).toMatchObject({ type: "laptop", mac: "00:1a:2b:3c:4d:5e", note: "a\nb" });
    expect(rows[0]!.name).toBe(rows[0]!.name.trim());
  });

  it("final rows and summary agree: rows.length = summary.create; rows with ownerId = summary.assign", () => {
    const { report, rows } = run(
      [good(2, { owner_email: "a@x.com" }), good(3), rec(4, {})],
      owned({ "a@x.com": [OWNER] }),
    );
    expect(rows.length).toBe(report.summary.create);
    expect(rows.filter((r) => r.ownerId !== null).length).toBe(report.summary.assign);
    expect(report.summary.inventory).toBe(rows.length - report.summary.assign);
  });
});
