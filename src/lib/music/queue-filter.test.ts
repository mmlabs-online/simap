import { describe, expect, it } from "vitest";
import { filterQueue } from "./queue-filter";

const it_ = (title: string, artist: string | null) => ({ track: { title, artist } });
const items = [it_("Song", "Alpha"), it_("Other", null), it_("TINH HÀ", "Ca sĩ")];

describe("filterQueue", () => {
  it("matches title or artist, case- and diacritic-insensitive", () => {
    expect(filterQueue(items, "tinh ha").map((m) => m.index)).toEqual([2]);
    expect(filterQueue(items, "ALPHA").map((m) => m.index)).toEqual([0]);
    expect(filterQueue(items, "ca si").map((m) => m.index)).toEqual([2]);
    expect(filterQueue(items, "tinh ha".normalize("NFD")).map((m) => m.index)).toEqual([2]);
    expect(filterQueue(items, "TINH HÀ".normalize("NFD")).map((m) => m.index)).toEqual([2]);
  });
  it("blank or whitespace query returns everything with real indexes", () => {
    expect(filterQueue(items, "").map((m) => m.index)).toEqual([0, 1, 2]);
    expect(filterQueue(items, "   ").map((m) => m.index)).toEqual([0, 1, 2]);
  });
  it("null artist is skipped without error; no match returns []", () => {
    expect(filterQueue(items, "other").map((m) => m.index)).toEqual([1]);
    expect(filterQueue(items, "zzz")).toEqual([]);
  });
});
