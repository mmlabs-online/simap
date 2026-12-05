import "server-only";
import { inflateSync } from "node:zlib";

export type DecodedPng = { ok: true; width: number; height: number; data: Uint8Array };

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const FAIL = { ok: false } as const;

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/**
 * Decodes a non-interlaced PNG to RGBA8 for the wardrobe sheet checks. Hardened for untrusted input: the IHDR size must
 * equal `expected` before anything is inflated, inflate output is capped at the exact expected size, and every
 * unsupported or malformed case returns `{ ok: false }`. It never throws. Run `parsePng` first (CRC, APNG, IEND).
 */
export function decodePng(
  buf: Uint8Array,
  expected: { width: number; height: number },
): DecodedPng | typeof FAIL {
  try {
    return decode(buf, expected);
  } catch {
    return FAIL;
  }
}

function decode(
  bytes: Uint8Array,
  expected: { width: number; height: number },
): DecodedPng | typeof FAIL {
  const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (buf.length < 33 || SIGNATURE.some((v, i) => buf[i] !== v)) return FAIL;
  let pos = 8;
  let width = -1;
  let height = -1;
  let depth = 0;
  let type = -1;
  let palette: Uint8Array = Buffer.alloc(0);
  let trns: Uint8Array = Buffer.alloc(0);
  let havePlte = false;
  const idat: Buffer[] = [];
  let first = true;
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const name = buf.toString("latin1", pos + 4, pos + 8);
    if (pos + 12 + len > buf.length) return FAIL;
    const body = buf.subarray(pos + 8, pos + 8 + len);
    if (first) {
      if (name !== "IHDR" || len !== 13) return FAIL;
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      if (width !== expected.width || height !== expected.height) return FAIL;
      depth = body[8]!;
      type = body[9]!;
      if (body[10] !== 0 || body[11] !== 0 || body[12] !== 0) return FAIL;
      first = false;
    } else if (name === "PLTE") {
      palette = body;
      havePlte = true;
    } else if (name === "tRNS") trns = body;
    else if (name === "IDAT") idat.push(body);
    else if (name === "IEND") break;
    pos += 12 + len;
  }
  if (first) return FAIL;
  const ch = CHANNELS[type];
  if (!ch) return FAIL;
  if (!(type === 3 ? [1, 2, 4, 8].includes(depth) : depth === 8)) return FAIL;
  if (type === 3) {
    if (!havePlte || palette.length === 0 || palette.length % 3 !== 0) return FAIL;
    if (trns.length > palette.length / 3) return FAIL;
  } else if (type === 0 || type === 2) {
    if (trns.length > 0) return FAIL;
  }
  const bpp = Math.max(1, (ch * depth) >> 3);
  const stride = Math.ceil((width * ch * depth) / 8);
  const size = (stride + 1) * height;
  const raw = inflateSync(Buffer.concat(idat), { maxOutputLength: size });
  if (raw.length !== size) return FAIL;

  const rows = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)]!;
    if (f > 4) return FAIL;
    const src = y * (stride + 1) + 1;
    for (let i = 0; i < stride; i++) {
      const left = i >= bpp ? rows[y * stride + i - bpp]! : 0;
      const up = y > 0 ? rows[(y - 1) * stride + i]! : 0;
      const ul = y > 0 && i >= bpp ? rows[(y - 1) * stride + i - bpp]! : 0;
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
      rows[y * stride + i] = (raw[src + i]! + pred) & 0xff;
    }
  }

  const entries = palette.length / 3;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const r = y * stride;
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (type === 3) {
        const bit = x * depth;
        const idx = (rows[r + (bit >> 3)]! >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
        if (idx >= entries) return FAIL;
        data[o] = palette[idx * 3]!;
        data[o + 1] = palette[idx * 3 + 1]!;
        data[o + 2] = palette[idx * 3 + 2]!;
        data[o + 3] = idx < trns.length ? trns[idx]! : 255;
      } else {
        const i = r + x * ch;
        if (type === 0) {
          data[o] = data[o + 1] = data[o + 2] = rows[i]!;
          data[o + 3] = 255;
        } else if (type === 2) {
          data[o] = rows[i]!;
          data[o + 1] = rows[i + 1]!;
          data[o + 2] = rows[i + 2]!;
          data[o + 3] = 255;
        } else if (type === 4) {
          data[o] = data[o + 1] = data[o + 2] = rows[i]!;
          data[o + 3] = rows[i + 1]!;
        } else {
          data[o] = rows[i]!;
          data[o + 1] = rows[i + 1]!;
          data[o + 2] = rows[i + 2]!;
          data[o + 3] = rows[i + 3]!;
        }
      }
    }
  }
  return { ok: true, width, height, data };
}
