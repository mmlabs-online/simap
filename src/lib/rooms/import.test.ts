import { describe, expect, it } from "vitest";
import { parseCsv } from "@/lib/csv/parse";
import { mapRoomImportHeader, normalizeRoomImportRows } from "@/lib/validate/room-import";
import { canImportRooms, roomImportTemplate } from "./import";

describe("roomImportTemplate", () => {
  it("parses, maps and yields zero errors", () => {
    const parsed = parseCsv(roomImportTemplate().replace(/^﻿/, ""), { maxRows: 10 });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const header = mapRoomImportHeader(parsed.header)!;
    expect(header).not.toBeNull();
    const out = normalizeRoomImportRows(parsed.records, header);
    expect(parsed.records).toHaveLength(1);
    expect(out.errors).toEqual([]);
  });
});

describe("canImportRooms", () => {
  it("admin only", () => {
    expect(canImportRooms("admin")).toBe(true);
    expect(canImportRooms("manager")).toBe(false);
    expect(canImportRooms("user")).toBe(false);
  });
});
