import { describe, expect, it } from "vitest";
import type { CsvRecord } from "@/lib/csv/parse";
import {
  finalizeRoomImportRows,
  mapRoomImportHeader,
  normalizeRoomImportRows,
} from "./room-import";

const header = mapRoomImportHeader(["code", "name", "floor", "seats"])!;
const recs = (...rows: string[][]): CsvRecord[] => rows.map((cells, i) => ({ row: i + 2, cells }));
const run = (...rows: string[][]) => normalizeRoomImportRows(recs(...rows), header);
const errs = (...rows: string[][]) => run(...rows).errors;

describe("mapRoomImportHeader", () => {
  it("exact four columns, any order, case-insensitive, trimmed", () => {
    const h = mapRoomImportHeader([" Seats ", "NAME", "code", "Floor"]);
    expect(h?.index).toEqual({ seats: 0, name: 1, code: 2, floor: 3 });
  });
  it("missing, unknown or repeated column -> null", () => {
    expect(mapRoomImportHeader(["code", "name", "floor"])).toBeNull();
    expect(mapRoomImportHeader(["code", "name", "floor", "seats", "description"])).toBeNull();
    expect(mapRoomImportHeader(["code", "name", "floor", "seats", "code"])).toBeNull();
  });
});

describe("normalizeRoomImportRows", () => {
  it("name with Vietnamese diacritics: NFD input is stored NFC; a quoted comma passes", () => {
    const nfd = "Phòng họp Tầng 1".normalize("NFD");
    const r = run(["R1", nfd, "", "1"], ["R2", "A, B", "", "1"]);
    expect(r.errors).toEqual([]);
    expect(r.rows[0]!.name).toBe("Phòng họp Tầng 1".normalize("NFC"));
    expect(r.rows[1]!.name).toBe("A, B");
  });

  it("code is trimmed and upper-cased; bad code is invalid, blank is required", () => {
    expect(run([" r101 ", "N", "", "1"]).rows[0]!.code).toBe("R101");
    expect(errs(["A B", "N", "", "1"])).toEqual([{ row: 2, column: "code", code: "invalid" }]);
    expect(errs(["A".repeat(33), "N", "", "1"])).toEqual([
      { row: 2, column: "code", code: "invalid" },
    ]);
    expect(errs(["", "N", "", "1"])).toEqual([{ row: 2, column: "code", code: "required" }]);
  });

  it("name and floor limits; blank floor is null", () => {
    expect(errs(["A", "", "", "1"])).toEqual([{ row: 2, column: "name", code: "required" }]);
    expect(errs(["A", "x".repeat(121), "", "1"])).toEqual([
      { row: 2, column: "name", code: "invalid" },
    ]);
    expect(run(["A", "N", "  ", "1"]).rows[0]!.floor).toBeNull();
    expect(errs(["A", "N", "f".repeat(41), "1"])).toEqual([
      { row: 2, column: "floor", code: "invalid" },
    ]);
  });

  it("seats: 0, 1, ' 3 ' and 50 ok; blank is required; others invalid", () => {
    for (const [cell, n] of [
      ["0", 0],
      ["1", 1],
      [" 3 ", 3],
      ["50", 50],
    ] as const) {
      const r = run(["A", "N", "", cell]);
      expect(r.errors).toEqual([]);
      expect(r.rows[0]!.seats).toBe(n);
    }
    expect(errs(["A", "N", "", ""])).toEqual([{ row: 2, column: "seats", code: "required" }]);
    for (const bad of ["-1", "51", "abc", "2.0", "1e2", "3.5", "99999999999999999999"]) {
      expect(errs(["A", "N", "", bad])).toEqual([{ row: 2, column: "seats", code: "invalid" }]);
    }
  });

  it("codes differing only in case: the first is valid, later ones code_repeated", () => {
    const r = run(["a", "N", "", "1"], ["A", "N", "", "1"], ["a", "N", "", "1"]);
    expect(r.errors).toEqual([
      { row: 3, column: "code", code: "code_repeated" },
      { row: 4, column: "code", code: "code_repeated" },
    ]);
    expect(r.keys).toEqual(["A"]);
  });

  it("every error of a row is reported; row numbers are spreadsheet rows", () => {
    const records: CsvRecord[] = [{ row: 5, cells: ["A B", "", "f".repeat(41), "x"] }];
    const r = normalizeRoomImportRows(records, header);
    expect(r.errors.map((e) => `${e.row}:${e.column}:${e.code}`)).toEqual([
      "5:code:invalid",
      "5:name:required",
      "5:floor:invalid",
      "5:seats:invalid",
    ]);
  });

  it("extra non-blank cells beyond the header -> bad_columns", () => {
    expect(errs(["A", "N", "", "1", "extra"])).toEqual([
      { row: 2, column: null, code: "bad_columns" },
    ]);
    expect(errs(["A", "N", "", "1", " "])).toEqual([]);
  });

  it("a leading formula guard quote is removed", () => {
    expect(run(["A", "'=X", "", "1"]).rows[0]!.name).toBe("=X");
  });

  it("seatTotal counts only rows without errors", () => {
    expect(run(["A", "N", "", "4"], ["B", "", "", "9"]).seatTotal).toBe(4);
  });
});

describe("finalizeRoomImportRows", () => {
  it("a taken code is code_taken; the summary counts only valid rows", () => {
    const p1 = run(["A", "N", "", "2"], ["B", "N", "", "3"]);
    const out = finalizeRoomImportRows(p1, { taken: new Set(["B"]) });
    expect(out.report.errors).toEqual([{ row: 3, column: "code", code: "code_taken" }]);
    expect(out.report.okToImport).toBe(false);
    expect(out.report.summary).toEqual({ rooms: 1, seats: 2 });
    expect(out.rows).toEqual([]);
  });

  it("no errors: rows are returned", () => {
    const out = finalizeRoomImportRows(run(["A", "N", "1", "2"]), { taken: new Set() });
    expect(out.report).toEqual({
      okToImport: true,
      rows: 1,
      errors: [],
      summary: { rooms: 1, seats: 2 },
    });
    expect(out.rows).toEqual([{ row: 2, code: "A", name: "N", floor: "1", seats: 2 }]);
  });
});
