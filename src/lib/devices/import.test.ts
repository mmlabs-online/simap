import { describe, expect, it } from "vitest";
import { decodeCsv, parseCsv } from "@/lib/csv/parse";
import { DEVICE_IMPORT_COLUMNS, deviceImportTemplate } from "./import";

describe("device import template", () => {
  it("template: BOM, CRLF after every line, columns in spec order, exactly one example row", () => {
    const t = deviceImportTemplate();
    expect(t.startsWith("﻿")).toBe(true);
    const lines = t.slice(1).split("\r\n");
    expect(lines).toHaveLength(3);
    expect(lines[2]).toBe("");
    expect(lines[0]).toBe(
      "name,type,inventory_no,mac,serial,manufacturer,brand,owner_email,expiry_date,note",
    );
    expect(t.replaceAll("\r\n", "")).not.toMatch(/[\r\n]/);
  });

  it("template round-trips through parseCsv (header and example row)", () => {
    const d = decodeCsv(new TextEncoder().encode(deviceImportTemplate()));
    if (!d.ok) throw new Error("decode");
    const p = parseCsv(d.text, { maxRows: 1000 });
    if (!p.ok) throw new Error("parse");
    expect(p.header).toEqual([...DEVICE_IMPORT_COLUMNS]);
    expect(p.records).toHaveLength(1);
    expect(p.records[0]!.row).toBe(2);
    expect(p.records[0]!.cells).toHaveLength(DEVICE_IMPORT_COLUMNS.length);
    expect(p.records[0]!.cells[2]).toBe("INV-0001");
  });
});
