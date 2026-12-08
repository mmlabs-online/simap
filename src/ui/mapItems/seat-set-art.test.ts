import { describe, expect, it, vi } from "vitest";
import { emptySetArt } from "@/lib/seat-sets/art";
import { mapItemsCopy } from "../copy/mapItems";
import { mapItemErrorMessage } from "./map-items-state";
import {
  checkSeatSetImage,
  initialSetArtDir,
  setArtDirOptions,
  setArtErrorMessage,
  setArtImageEntries,
  setArtOf,
  setArtOutcome,
  setArtSections,
  setArtSize,
} from "./seat-set-art";
import { seatSet } from "./test-items";

const SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array) {
  const out = new Uint8Array(12 + data.length);
  const v = new DataView(out.buffer);
  v.setUint32(0, data.length);
  out.set(
    [...type].map((ch) => ch.charCodeAt(0)),
    4,
  );
  out.set(data, 8);
  v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}
const join = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};
function png(w = 64, h = 64, padTo = 0) {
  const hdr = new Uint8Array(13);
  const v = new DataView(hdr.buffer);
  v.setUint32(0, w);
  v.setUint32(4, h);
  hdr.set([8, 6, 0, 0, 0], 8);
  const base = (pad: Uint8Array[]) =>
    join(
      new Uint8Array(SIG),
      chunk("IHDR", hdr),
      ...pad,
      chunk("IDAT", new Uint8Array([1, 2, 3])),
      chunk("IEND", new Uint8Array(0)),
    );
  if (!padTo) return base([]);
  const need = padTo - base([]).length - 12;
  return base([chunk("tEXt", new Uint8Array(need))]);
}
const fileOf = (bytes: Uint8Array) => ({
  size: bytes.length,
  arrayBuffer: async () =>
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) as ArrayBuffer,
});

const e = mapItemsCopy.art.errors;

describe("seat-set-art", () => {
  it("setArtOf returns emptySetArt() when art is missing", () => {
    expect(setArtOf(seatSet())).toEqual(emptySetArt());
    const art = emptySetArt();
    art.desk.s = { hasImage: true, imageVersion: 3 };
    expect(setArtOf(seatSet({ art }))).toBe(art);
  });

  it("setArtSections: desk_chair has desk and chair with n/e/s/w; desk only desk; chair only chair; unknown key drops", () => {
    const both = setArtSections(seatSet());
    expect(both.map((s) => s.role)).toEqual(["desk", "chair"]);
    expect(both[0]!.dirs).toEqual(["n", "e", "s", "w"]);
    expect(setArtSections(seatSet({ mode: "desk", chairKey: null })).map((s) => s.role)).toEqual([
      "desk",
    ]);
    expect(setArtSections(seatSet({ mode: "chair", deskKey: null })).map((s) => s.role)).toEqual([
      "chair",
    ]);
    expect(setArtSections(seatSet({ deskKey: "nope.item" })).map((s) => s.role)).toEqual(["chair"]);
  });

  it("setArtDirOptions is the union in n/e/s/w order; initialSetArtDir prefers s", () => {
    const opts = setArtDirOptions([
      { role: "desk", itemKey: "a", dirs: ["w", "n"] },
      { role: "chair", itemKey: "b", dirs: ["e"] },
    ]);
    expect(opts).toEqual(["n", "e", "w"]);
    expect(initialSetArtDir(opts)).toBe("n");
    expect(initialSetArtDir(["n", "s"])).toBe("s");
  });

  it("setArtImageEntries lists set:<id>|<role>|<dir> for used roles and allowed dirs with version; missing art is hasImage false", () => {
    const art = emptySetArt();
    art.desk.e = { hasImage: true, imageVersion: 4 };
    art.chair.n = { hasImage: true, imageVersion: 9 };
    const entries = setArtImageEntries(seatSet({ id: "x", mode: "desk", chairKey: null, art }));
    expect(entries).toHaveLength(4);
    expect(entries.every((en) => en.id.startsWith("set:x|desk|"))).toBe(true);
    expect(entries.find((en) => en.id === "set:x|desk|e")).toEqual({
      id: "set:x|desk|e",
      hasImage: true,
      imageVersion: 4,
    });
    expect(setArtImageEntries(seatSet()).every((en) => !en.hasImage)).toBe(true);
  });

  it("checkSeatSetImage: over 64 KB, non-PNG, APNG, sizes", async () => {
    const read = vi.fn();
    expect(await checkSeatSetImage({ size: 65537, arrayBuffer: read }, "desk", "n")).toEqual({
      ok: false,
      code: "image_too_large",
    });
    expect(read).not.toHaveBeenCalled();
    expect(await checkSeatSetImage(fileOf(new Uint8Array(20)), "desk", "n")).toEqual({
      ok: false,
      code: "image_not_png",
    });
    const apng = png(64, 32);
    const withActl = join(
      apng.subarray(0, 33),
      chunk("acTL", new Uint8Array(8)),
      apng.subarray(33),
    );
    expect((await checkSeatSetImage(fileOf(withActl), "desk", "n")).ok).toBe(false);
    expect((await checkSeatSetImage(fileOf(png(64, 32)), "desk", "n")).ok).toBe(true);
    expect((await checkSeatSetImage(fileOf(png(64, 64)), "desk", "n")).ok).toBe(true);
    expect(await checkSeatSetImage(fileOf(png(64, 32)), "desk", "e")).toEqual({
      ok: false,
      code: "image_bad_size",
      px: { width: 64, height: 32 },
    });
    expect((await checkSeatSetImage(fileOf(png(32, 32)), "chair", "s")).ok).toBe(true);
    expect((await checkSeatSetImage(fileOf(png(32, 65)), "chair", "s")).ok).toBe(false);
  });

  it("setArtErrorMessage uses the art copy and falls back to mapItemErrorMessage", () => {
    expect(setArtErrorMessage("image_too_large", "desk", "n")).toBe(e.image_too_large);
    expect(setArtErrorMessage("image_not_png", "desk", "n")).toBe(e.image_not_png);
    expect(setArtErrorMessage("read_failed", "chair", "n")).toBe(e.read_failed);
    expect(setArtErrorMessage("image_changed", "chair", "n")).toBe(e.image_changed);
    const m = setArtErrorMessage("image_bad_size", "desk", "e", { width: 64, height: 32 });
    expect(m).toContain("64 × 32 px");
    expect(m).toContain("East needs 32 × 64 px, up to 32 × 96 px");
    expect(setArtErrorMessage("drive_error", "desk", "s")).toBe(mapItemErrorMessage("drive_error"));
  });

  it("setArtOutcome: ok saved, not_found gone, image_changed reload, other error", () => {
    expect(setArtOutcome({ ok: true, value: 1 }, "desk", "s")).toEqual({ kind: "saved" });
    expect(setArtOutcome({ ok: false, code: "not_found" }, "desk", "s")).toEqual({ kind: "gone" });
    expect(setArtOutcome({ ok: false, code: "image_changed" }, "desk", "s")).toEqual({
      kind: "reload",
      message: e.image_changed,
    });
    expect(setArtOutcome({ ok: false, code: "drive_error" }, "desk", "s").kind).toBe("error");
  });

  it("setArtSize: desk n 64x32-64, desk e 32x64-96, chair 32x32-64", () => {
    expect(setArtSize("desk", "n")).toEqual({ w: 64, hMin: 32, hMax: 64 });
    expect(setArtSize("desk", "e")).toEqual({ w: 32, hMin: 64, hMax: 96 });
    expect(setArtSize("chair", "s")).toEqual({ w: 32, hMin: 32, hMax: 64 });
  });
});
