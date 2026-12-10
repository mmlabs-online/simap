import { describe, expect, it } from "vitest";
import {
  parseUploadQuery,
  uploadFields,
  uploadLicence,
  validateHiddenBody,
  validatePickBody,
  validatePlaylistAddBody,
  validatePlaylistOrderBody,
  validateSkipBody,
  validateTrackPatch,
  validateUploadQuery,
} from "./music";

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

describe("skip and pick bodies (SIM-157)", () => {
  const U1 = "5b0c9a4e-1f3d-4c6a-9d2e-7a8b1c2d3e4f";
  const U2 = "6b0c9a4e-1f3d-4c6a-9d2e-7a8b1c2d3e4f";
  it("skip: exactly a canonical trackId", () => {
    expect(validateSkipBody({ trackId: U1 })).toEqual({ ok: true, value: { trackId: U1 } });
    for (const b of [
      null,
      [],
      {},
      { trackId: "x" },
      { trackId: U1.toUpperCase() },
      { trackId: U1, extra: 1 },
    ]) {
      expect(validateSkipBody(b)).toEqual({ ok: false, status: 400, code: "invalid_request" });
    }
  });
  it("pick: currentTrackId may be null; anything else is 400", () => {
    expect(validatePickBody({ currentTrackId: null, trackId: U1 })).toEqual({
      ok: true,
      value: { currentTrackId: null, trackId: U1 },
    });
    expect(validatePickBody({ currentTrackId: U2, trackId: U1 }).ok).toBe(true);
    for (const b of [
      { trackId: U1 },
      { currentTrackId: U2 },
      { currentTrackId: "x", trackId: U1 },
      { currentTrackId: U2, trackId: null },
      { currentTrackId: U2, trackId: U1, more: 1 },
      "x",
    ]) {
      expect(validatePickBody(b).ok).toBe(false);
    }
  });
});

describe("playlist bodies", () => {
  const U1 = "5b0c9a4e-1f3d-4c6a-9d2e-7a8b1c2d3e4f";
  const BAD = { ok: false, status: 400, code: "invalid_request" };
  const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  it("add: exactly {trackId} canonical uuid", () => {
    expect(validatePlaylistAddBody({ trackId: U1 })).toEqual({ ok: true, value: { trackId: U1 } });
    for (const b of [
      null,
      [],
      "x",
      { trackId: "x" },
      { trackId: U1.toUpperCase() },
      { trackId: U1, a: 1 },
    ]) {
      expect(validatePlaylistAddBody(b)).toEqual(BAD);
    }
  });
  it("order: exactly {trackIds}; 0 and 100 ok; 101, duplicate, non-uuid, non-array, extra keys are 400", () => {
    const ids = (n: number) => Array.from({ length: n }, (_, i) => uuid(i + 1));
    expect(validatePlaylistOrderBody({ trackIds: [] })).toEqual({
      ok: true,
      value: { trackIds: [] },
    });
    expect(validatePlaylistOrderBody({ trackIds: ids(100) }).ok).toBe(true);
    for (const b of [
      { trackIds: ids(101) },
      { trackIds: [U1, U1] },
      { trackIds: ["x"] },
      { trackIds: U1 },
      { trackIds: [], extra: 1 },
      {},
      null,
    ]) {
      expect(validatePlaylistOrderBody(b)).toEqual(BAD);
    }
  });
});

describe("member upload validators", () => {
  it("parseUploadQuery: unknown key, repeated key or missing title is 400", () => {
    const p = (x: string) => parseUploadQuery(new URLSearchParams(x));
    expect(p("title=a&x=1")).toMatchObject({ ok: false, status: 400 });
    expect(p("title=a&title=b")).toMatchObject({ ok: false, status: 400 });
    expect(p("licence=confirmed")).toMatchObject({ ok: false, status: 400 });
    expect(p("title=a&licence=confirmed")).toEqual({
      ok: true,
      value: { title: "a", artist: null, licence: "confirmed" },
    });
  });
  it("uploadLicence: only confirmed passes", () => {
    expect(uploadLicence("confirmed")).toEqual({ ok: true });
    for (const v of [null, "yes", ""]) {
      expect(uploadLicence(v)).toEqual({
        ok: false,
        status: 422,
        code: "licence_not_confirmed",
      });
    }
  });
  it("uploadFields: NFC, title length, whitespace, empty artist", () => {
    expect(uploadFields({ title: "So\u0301ng gio\u0301", artist: null })).toEqual({
      ok: true,
      value: { title: "S\u00f3ng gi\u00f3", artist: null },
    });
    expect(uploadFields({ title: "a".repeat(100), artist: "" }).ok).toBe(true);
    expect(uploadFields({ title: "a".repeat(101), artist: null })).toMatchObject({
      code: "invalid_option",
    });
    expect(uploadFields({ title: "   ", artist: null })).toMatchObject({ code: "invalid_option" });
    expect(uploadFields({ title: "a", artist: "x".repeat(101) })).toMatchObject({
      code: "invalid_option",
    });
  });
  it("validateUploadQuery keeps its order: bad title with no licence is invalid_option", () => {
    expect(q("title=%20%20")).toMatchObject({ status: 422, code: "invalid_option" });
  });
});
