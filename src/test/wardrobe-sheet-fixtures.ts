import { Buffer } from "node:buffer";
import { deflateSync } from "node:zlib";
import { INDEX_COLOURS } from "@/lib/sprites/palette";
import type { UploadSlot } from "@/lib/sprites/wardrobe";
import { wardrobeTemplate } from "@/lib/sprites/wardrobe-template";

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (const x of b) {
    c ^= x;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function chunk(name: string, body: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + body.length);
  out.writeUInt32BE(body.length, 0);
  out.write(name, 4, "latin1");
  out.set(body, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length);
  return out;
}

export type RawPngOptions = {
  width: number;
  height: number;
  depth?: number;
  type?: number;
  interlace?: number;
  compression?: number;
  filterMethod?: number;
  /** The scanline bytes before deflate (each row: filter byte + data). */
  raw: Uint8Array;
  /** The compressed IDAT payload, when it must not be `deflateSync(raw)`. */
  idat?: Uint8Array;
  plte?: Uint8Array;
  trns?: Uint8Array;
  /** Extra chunks written between IHDR and IDAT, for example `["acTL", body]`. */
  extra?: [string, Uint8Array][];
};

/** Any PNG, valid or not, with correct chunk CRCs. */
export function rawPng(o: RawPngOptions): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(o.width, 0);
  ihdr.writeUInt32BE(o.height, 4);
  ihdr[8] = o.depth ?? 8;
  ihdr[9] = o.type ?? 6;
  ihdr[10] = o.compression ?? 0;
  ihdr[11] = o.filterMethod ?? 0;
  ihdr[12] = o.interlace ?? 0;
  return Buffer.concat([
    SIGNATURE,
    chunk("IHDR", ihdr),
    ...(o.plte ? [chunk("PLTE", o.plte)] : []),
    ...(o.trns ? [chunk("tRNS", o.trns)] : []),
    ...(o.extra ?? []).map(([n, b]) => chunk(n, b)),
    chunk("IDAT", o.idat ?? deflateSync(o.raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const paeth = (a: number, b: number, c: number) => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

/** RGBA8 scanlines, each row filtered with `filter(y)` (default 0). */
export function rgbaScanlines(
  w: number,
  h: number,
  data: Uint8Array,
  filter: (y: number) => number = () => 0,
): Buffer {
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    const f = filter(y);
    raw[y * (stride + 1)] = f;
    for (let i = 0; i < stride; i++) {
      const cur = data[y * stride + i]!;
      const left = i >= 4 ? data[y * stride + i - 4]! : 0;
      const up = y > 0 ? data[(y - 1) * stride + i]! : 0;
      const ul = y > 0 && i >= 4 ? data[(y - 1) * stride + i - 4]! : 0;
      const pred =
        f === 0
          ? 0
          : f === 1
            ? left
            : f === 2
              ? up
              : f === 3
                ? (left + up) >> 1
                : paeth(left, up, ul);
      raw[y * (stride + 1) + 1 + i] = (cur - pred) & 0xff;
    }
  }
  return raw;
}

/** An RGBA8 PNG of `data` (4 bytes per pixel). */
export function encodeRgba(
  w: number,
  h: number,
  data: Uint8Array,
  o: { filter?: (y: number) => number; extra?: [string, Uint8Array][] } = {},
): Buffer {
  return rawPng({
    width: w,
    height: h,
    raw: rgbaScanlines(w, h, data, o.filter),
    extra: o.extra,
  });
}

/**
 * Pixels of a valid sheet for `slot`: every required cell has a 4 x 4 opaque block (an index colour when `index`,
 * else a plain colour) and a transparent rest. `skip` lists cell labels left empty.
 */
export function sheetPixels(
  slot: UploadSlot,
  o: { index?: boolean; skip?: string[]; fill?: string[] } = {},
): { width: number; height: number; data: Uint8Array } {
  const tpl = wardrobeTemplate(slot);
  const data = new Uint8Array(tpl.width * tpl.height * 4);
  const paint = (rect: [number, number, number, number], n: number, rgb: readonly number[]) => {
    for (let y = rect[1]; y < rect[1] + n; y++)
      for (let x = rect[0]; x < rect[0] + n; x++)
        data.set([rgb[0]!, rgb[1]!, rgb[2]!, 255], (y * tpl.width + x) * 4);
  };
  for (const c of tpl.cells) {
    if (!c.required || o.skip?.includes(c.label)) continue;
    const full = o.fill?.includes(c.label);
    paint(c.rect, full ? c.rect[2] : 4, o.index ? INDEX_COLOURS[0] : [200, 30, 30]);
  }
  return { width: tpl.width, height: tpl.height, data };
}

/** A valid sheet PNG for `slot` (see `sheetPixels`). */
export function filledSheet(
  slot: UploadSlot,
  o: { index?: boolean; skip?: string[]; fill?: string[] } = {},
): Buffer {
  const p = sheetPixels(slot, o);
  return encodeRgba(p.width, p.height, p.data);
}
