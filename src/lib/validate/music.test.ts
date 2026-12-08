import { describe, expect, it } from "vitest";
import { validateHiddenBody, validateTrackPatch, validateUploadQuery } from "./music";

const q = (s: string) => validateUploadQuery(new URLSearchParams(s));
const enc = (o: Record<string, string>) => new URLSearchParams(o).toString();

describe("validateUploadQuery", () => {
  it("title NFC + trim + whitespace collapse; decomposed Vietnamese counts as composed; 100 ok, 101 invalid_option", () => {
    const decomposed = "Vị̂t   Nam ".normalize("NFD");
    const r = q(enc({ title: `  ${decomposed} `, licence: "confirmed" }));
    expect(r).toEqual({ ok: true, value: { title: "Vị̂t Nam".normalize("NFC"), artist: null } });
    // 100 composed code points written decomposed (200 code points raw) is still accepted.
    const long = "ệ".repeat(100).normalize("NFD");
    expect(q(enc({ title: long, licence: "confirmed" })).ok).toBe(true);
    expect(q(enc({ title: "a".repeat(100), licence: "confirmed" })).ok).toBe(true);
    expect(q(enc({ title: "a".repeat(101), licence: "confirmed" }))).toEqual({
      ok: false,
      status: 422,
      code: "invalid_option",
    });
  });

  it("emoji counted by code point; control chars invalid_option; empty artist or absent is null; artist 101 invalid_option", () => {
    expect(q(enc({ title: "😀".repeat(100), licence: "confirmed" })).ok).toBe(true);
    expect(q(enc({ title: "😀".repeat(101), licence: "confirmed" })).ok).toBe(false);
    expect(q(enc({ title: "a\u0007b", licence: "confirmed" }))).toMatchObject({
      code: "invalid_option",
    });
    expect(q(enc({ title: "t", artist: "", licence: "confirmed" }))).toMatchObject({
      ok: true,
      value: { artist: null },
    });
    expect(q(enc({ title: "t", artist: "A", licence: "confirmed" }))).toMatchObject({
      value: { artist: "A" },
    });
    expect(q(enc({ title: "t", artist: "a".repeat(101), licence: "confirmed" }))).toMatchObject({
      status: 422,
      code: "invalid_option",
    });
  });

  it("unknown key, repeated key, missing title are 400; licence absent / yes / empty is 422 licence_not_confirmed, checked last", () => {
    expect(q("title=a&licence=confirmed&x=1")).toMatchObject({ status: 400 });
    expect(q("title=a&title=b&licence=confirmed")).toMatchObject({ status: 400 });
    expect(q("licence=confirmed")).toMatchObject({ status: 400, code: "invalid_request" });
    for (const s of ["title=a", "title=a&licence=yes", "title=a&licence="]) {
      expect(q(s)).toEqual({ ok: false, status: 422, code: "licence_not_confirmed" });
    }
    expect(q(enc({ title: "a".repeat(101) }))).toMatchObject({ code: "invalid_option" });
  });
});

describe("validateTrackPatch", () => {
  it("{} / extra key / non-object are invalid_request; artist null clears; title null is invalid_option", () => {
    for (const b of [{}, { title: "a", x: 1 }, null, [], "x"]) {
      expect(validateTrackPatch(b)).toEqual({ ok: false, status: 400, code: "invalid_request" });
    }
    expect(validateTrackPatch({ artist: null })).toEqual({ ok: true, value: { artist: null } });
    expect(validateTrackPatch({ title: null })).toEqual({
      ok: false,
      status: 422,
      code: "invalid_option",
    });
    expect(validateTrackPatch({ title: " T ", artist: " A " })).toEqual({
      ok: true,
      value: { title: "T", artist: "A" },
    });
  });
});

describe("validateHiddenBody", () => {
  it("accepts only {hidden: boolean}", () => {
    expect(validateHiddenBody({ hidden: true })).toEqual({ ok: true, value: true });
    expect(validateHiddenBody({ hidden: false })).toEqual({ ok: true, value: false });
    for (const b of [{}, { hidden: "true" }, { hidden: true, x: 1 }, null, []]) {
      expect(validateHiddenBody(b).ok).toBe(false);
    }
  });
});
