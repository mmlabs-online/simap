import { describe, expect, it } from "vitest";
import { decodeCsv, parseCsv } from "./parse";

const enc = (s: string) => new TextEncoder().encode(s);
const P = (s: string, maxRows = 1000) => parseCsv(s, { maxRows });
const ok = (s: string, maxRows = 1000) => {
  const r = P(s, maxRows);
  if (!r.ok) throw new Error(r.code);
  return r;
};

describe("decodeCsv", () => {
  it("strips a UTF-8 BOM; decodeCsv refuses invalid UTF-8 (not_csv)", () => {
    expect(decodeCsv(enc("﻿a,b"))).toEqual({ ok: true, text: "a,b" });
    expect(decodeCsv(new Uint8Array([0x61, 0xff, 0xfe]))).toEqual({ ok: false, code: "not_csv" });
  });
});

describe("parseCsv", () => {
  it("CRLF and LF line endings; trailing newline adds no record; fully blank lines are skipped", () => {
    const a = ok("h1,h2\r\n1,2\r\n3,4\r\n");
    expect(a.header).toEqual(["h1", "h2"]);
    expect(a.records.map((r) => r.cells)).toEqual([
      ["1", "2"],
      ["3", "4"],
    ]);
    const b = ok("h1,h2\n1,2\n\n\n3,4");
    expect(b.records.map((r) => r.cells)).toEqual([
      ["1", "2"],
      ["3", "4"],
    ]);
  });

  it("quoted comma, escaped quote, quoted CR/LF kept inside the cell", () => {
    const r = ok('h\r\n"a,b"\r\n"say ""hi"""\r\n"x\r\ny\nz"\r\n');
    expect(r.records.map((x) => x.cells[0])).toEqual(["a,b", 'say "hi"', "x\r\ny\nz"]);
  });

  it("Vietnamese diacritics survive (precomposed and decomposed input)", () => {
    const pre = "Nguyễn";
    const dec = "Nguyễn";
    const r = ok(`h\n${pre}\n${dec}\n`);
    expect(r.records.map((x) => x.cells[0])).toEqual([pre, dec]);
  });

  it("unterminated quote or text after a closing quote -> bad_csv; quote inside an unquoted cell kept literally", () => {
    expect(P('h\n"abc')).toEqual({ ok: false, code: "bad_csv" });
    expect(P('h\n"abc"x\n')).toEqual({ ok: false, code: "bad_csv" });
    expect(ok('h\na"b,c\n').records[0]!.cells).toEqual(['a"b', "c"]);
  });

  it("1,000 rows ok, 1,001 -> too_many_rows (stops counting early); header only -> no_rows; empty -> no_rows", () => {
    const rows = (n: number) => "h\n" + Array.from({ length: n }, (_, i) => `r${i}`).join("\n");
    expect(ok(rows(1000)).records).toHaveLength(1000);
    expect(P(rows(1001))).toEqual({ ok: false, code: "too_many_rows" });
    // the cap is reported even when a later quote is unterminated: counting stopped first
    expect(P(rows(1001) + '\n"open')).toEqual({ ok: false, code: "too_many_rows" });
    expect(P("h\n")).toEqual({ ok: false, code: "no_rows" });
    expect(P("")).toEqual({ ok: false, code: "no_rows" });
  });

  it("records carry their spreadsheet row number (header = 1) across quoted newlines", () => {
    const r = ok('h,i\n"a\nb",1\n\nc,2\n');
    expect(r.records.map((x) => x.row)).toEqual([2, 4]);
  });
});
