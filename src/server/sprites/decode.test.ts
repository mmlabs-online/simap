import { deflateSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { encodeRgba, rawPng, rgbaScanlines } from "@/test/wardrobe-sheet-fixtures";
import { decodePng } from "./decode";

vi.mock("server-only", () => ({}));

const W = 5;
const H = 6;
const SIZE = { width: W, height: H };
const pixels = () => {
  const d = new Uint8Array(W * H * 4);
  for (let i = 0; i < d.length; i++) d[i] = (i * 37 + 11) & 0xff;
  return d;
};
const ok = (r: ReturnType<typeof decodePng>) => {
  if (!r.ok) throw new Error("expected ok");
  return r;
};

describe("decodePng", () => {
  it("RGBA8 round-trip with filters 0-4 equals the source pixels", () => {
    const src = pixels();
    for (let f = 0; f <= 4; f++) {
      const r = ok(decodePng(encodeRgba(W, H, src, { filter: () => f }), SIZE));
      expect([r.width, r.height]).toEqual([W, H]);
      expect(Array.from(r.data)).toEqual(Array.from(src));
    }
    const mixed = encodeRgba(W, H, src, { filter: (y) => y % 5 });
    expect(Array.from(ok(decodePng(mixed, SIZE)).data)).toEqual(Array.from(src));
  });

  it("palette type 3 at 8, 4, 2 and 1 bits, with tRNS, decodes to RGBA", () => {
    const plte = Uint8Array.from([255, 0, 0, 0, 255, 0, 0, 0, 255, 9, 9, 9]);
    for (const depth of [8, 4, 2, 1]) {
      const colours = depth === 1 ? 2 : 4;
      const stride = Math.ceil((W * depth) / 8);
      const raw = Buffer.alloc((stride + 1) * H);
      const idx = (x: number, y: number) => (x + y) % colours;
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const bit = x * depth;
          raw[y * (stride + 1) + 1 + (bit >> 3)]! |= idx(x, y) << (8 - depth - (bit & 7));
        }
      const png = rawPng({
        width: W,
        height: H,
        depth,
        type: 3,
        raw,
        plte,
        trns: Uint8Array.from([0, 128]),
      });
      const r = ok(decodePng(png, SIZE));
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const i = idx(x, y);
          const o = (y * W + x) * 4;
          expect(Array.from(r.data.subarray(o, o + 4))).toEqual([
            plte[i * 3],
            plte[i * 3 + 1],
            plte[i * 3 + 2],
            i === 0 ? 0 : i === 1 ? 128 : 255,
          ]);
        }
    }
  });

  it("types 0, 2 and 4 at 8 bits decode; tRNS on type 0 or 2 is refused", () => {
    const mk = (type: number, ch: number, trns?: Uint8Array) => {
      const raw = Buffer.alloc((W * ch + 1) * H);
      for (let y = 0; y < H; y++)
        for (let i = 0; i < W * ch; i++) raw[y * (W * ch + 1) + 1 + i] = (y * 31 + i * 7) & 0xff;
      return rawPng({ width: W, height: H, type, raw, trns });
    };
    const g = ok(decodePng(mk(0, 1), SIZE));
    expect(Array.from(g.data.subarray(0, 8))).toEqual([0, 0, 0, 255, 7, 7, 7, 255]);
    const rgb = ok(decodePng(mk(2, 3), SIZE));
    expect(Array.from(rgb.data.subarray(0, 4))).toEqual([0, 7, 14, 255]);
    const ga = ok(decodePng(mk(4, 2), SIZE));
    expect(Array.from(ga.data.subarray(0, 4))).toEqual([0, 0, 0, 7]);
    expect(decodePng(mk(0, 1, Uint8Array.from([0, 1])), SIZE).ok).toBe(false);
    expect(decodePng(mk(2, 3, Uint8Array.from([0, 1, 0, 2, 0, 3])), SIZE).ok).toBe(false);
  });

  it("interlaced, 16-bit, bad methods and unknown colour type are refused", () => {
    const raw = rgbaScanlines(W, H, pixels());
    const base = { width: W, height: H, raw };
    expect(decodePng(rawPng({ ...base, interlace: 1 }), SIZE).ok).toBe(false);
    expect(decodePng(rawPng({ ...base, depth: 16 }), SIZE).ok).toBe(false);
    expect(decodePng(rawPng({ ...base, compression: 1 }), SIZE).ok).toBe(false);
    expect(decodePng(rawPng({ ...base, filterMethod: 1 }), SIZE).ok).toBe(false);
    expect(decodePng(rawPng({ ...base, type: 5 }), SIZE).ok).toBe(false);
  });

  it("a bomb (IDAT inflating past the expected size) is refused without throwing", () => {
    const size = { width: 160, height: 48 };
    const raw = Buffer.alloc((160 * 4 + 1) * 48 + 5_000_000);
    expect(() => decodePng(rawPng({ ...size, raw }), size)).not.toThrow();
    expect(decodePng(rawPng({ ...size, raw }), size).ok).toBe(false);
  });

  it("truncated inflate, bad filter byte, palette index out of range, type 3 without PLTE are refused", () => {
    const raw = rgbaScanlines(W, H, pixels());
    const good = deflateSync(raw);
    expect(
      decodePng(rawPng({ width: W, height: H, raw, idat: good.subarray(0, good.length - 8) }), SIZE)
        .ok,
    ).toBe(false);
    const badFilter = Buffer.from(raw);
    badFilter[0] = 5;
    expect(decodePng(rawPng({ width: W, height: H, raw: badFilter }), SIZE).ok).toBe(false);
    const short = rgbaScanlines(W, H - 1, pixels().subarray(0, W * 4 * (H - 1)));
    expect(decodePng(rawPng({ width: W, height: H, raw: short }), SIZE).ok).toBe(false);

    const rows = Buffer.alloc((W + 1) * H);
    rows[1] = 3;
    const plte = Uint8Array.from([1, 2, 3, 4, 5, 6]);
    const p3 = { width: W, height: H, type: 3, raw: rows };
    expect(decodePng(rawPng({ ...p3, plte }), SIZE).ok).toBe(false);
    expect(decodePng(rawPng(p3), SIZE).ok).toBe(false);
    expect(decodePng(rawPng({ ...p3, plte: Uint8Array.from([1, 2]) }), SIZE).ok).toBe(false);
  });

  it("an IHDR size different from the expected one is refused", () => {
    const png = encodeRgba(W, H, pixels());
    expect(decodePng(png, { width: W + 1, height: H }).ok).toBe(false);
    expect(decodePng(png, { width: W, height: H + 1 }).ok).toBe(false);
  });

  it("garbage and short input never throw", () => {
    expect(decodePng(new Uint8Array(0), SIZE).ok).toBe(false);
    expect(decodePng(new Uint8Array(100).fill(7), SIZE).ok).toBe(false);
  });
});
