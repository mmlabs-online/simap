// Pure audio inspection for uploads (SIM-154, PRE-13, OQ-152): sniffs MP3 / MP4 (AAC) and reads the duration from the
// bytes themselves. Never throws; the caller applies the 10-minute limit. ID3 tags are not stripped.
import type { MusicFormat } from "@/lib/music/types";

export type AudioInspection =
  | { ok: true; format: MusicFormat; durationMs: number }
  | { ok: false; code: "audio_invalid" };

const INVALID = { ok: false, code: "audio_invalid" } as const;

export function inspectAudio(bytes: Uint8Array): AudioInspection {
  try {
    if (bytes.length >= 8 && ascii(bytes, 4, 4) === "ftyp") {
      const ms = mp4DurationMs(bytes);
      return ms === null ? INVALID : { ok: true, format: "mp4", durationMs: ms };
    }
    const ms = mp3DurationMs(bytes);
    return ms === null ? INVALID : { ok: true, format: "mp3", durationMs: ms };
  } catch {
    return INVALID;
  }
}

function ascii(b: Uint8Array, at: number, n: number): string {
  let s = "";
  for (let i = at; i < at + n && i < b.length; i++) s += String.fromCharCode(b[i]);
  return s;
}

// ---------------------------------------------------------------- MP3

const BITRATES_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const BITRATES_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const RATES: Record<number, number[]> = {
  3: [44100, 48000, 32000], // MPEG-1
  2: [22050, 24000, 16000], // MPEG-2
  0: [11025, 12000, 8000], // MPEG-2.5
};
const MIN_FRAMES = 3;

type Frame = {
  version: number;
  rate: number;
  length: number;
  samples: number;
  mono: boolean;
  crc: boolean;
};

/** A strict MPEG audio layer III frame header at `at`, or null (layer I/II, free format, bad indexes, no sync). */
function frameAt(b: Uint8Array, at: number): Frame | null {
  if (at + 4 > b.length) return null;
  const b1 = b[at + 1];
  if (b[at] !== 0xff || (b1 & 0xe0) !== 0xe0) return null;
  const version = (b1 >> 3) & 3;
  if (version === 1 || ((b1 >> 1) & 3) !== 1) return null; // reserved version; only layer III
  const brIdx = b[at + 2] >> 4;
  const srIdx = (b[at + 2] >> 2) & 3;
  if (brIdx === 0 || brIdx === 15 || srIdx === 3) return null;
  const v1 = version === 3;
  const kbps = (v1 ? BITRATES_V1 : BITRATES_V2)[brIdx];
  const rate = RATES[version][srIdx];
  const pad = (b[at + 2] >> 1) & 1;
  const length = Math.floor(((v1 ? 144000 : 72000) * kbps) / rate) + pad;
  return {
    version,
    rate,
    length,
    samples: v1 ? 1152 : 576,
    mono: b[at + 3] >> 6 === 3,
    crc: (b1 & 1) === 0,
  };
}

/** True when the frame is a Xing / Info / VBRI header frame (it carries no audio and is not counted). */
function isInfoFrame(b: Uint8Array, at: number, f: Frame): boolean {
  const side = f.version === 3 ? (f.mono ? 17 : 32) : f.mono ? 9 : 17;
  const x = at + 4 + (f.crc ? 2 : 0) + side;
  const tag = ascii(b, x, 4);
  return tag === "Xing" || tag === "Info" || ascii(b, at + 4 + 32, 4) === "VBRI";
}

function mp3DurationMs(b: Uint8Array): number | null {
  let pos = 0;
  if (b.length >= 10 && ascii(b, 0, 3) === "ID3") {
    if ((b[6] | b[7] | b[8] | b[9]) & 0x80) return null; // syncsafe bytes have the top bit clear
    const size = (b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9];
    pos = 10 + size + (b[5] & 0x10 ? 10 : 0);
    if (pos >= b.length) return null;
  }
  const first = frameAt(b, pos);
  if (!first) return null;
  let frames = 0;
  let samples = 0;
  let counted = 0;
  for (let f: Frame | null = first; ; f = frameAt(b, pos)) {
    if (!f || f.version !== first.version || f.rate !== first.rate) break;
    if (f.length < 4 || pos + f.length > b.length) break;
    if (!(frames === 0 && isInfoFrame(b, pos, f))) {
      samples += f.samples;
      counted++;
    }
    frames++;
    pos += f.length;
  }
  // The frame scan is authoritative: Xing / VBRI frame counts are never trusted.
  if (frames < MIN_FRAMES || counted === 0) return null;
  const ms = Math.round((samples * 1000) / first.rate);
  return ms > 0 ? ms : null;
}

// ---------------------------------------------------------------- MP4

const MAX_DEPTH = 8;
const MAX_BOXES = 10_000;
const AAC_OTI = new Set([0x40, 0x66, 0x67, 0x68]);

type Box = { type: string; start: number; end: number };

class Mp4 {
  readonly view: DataView;
  boxes = 0;
  constructor(readonly b: Uint8Array) {
    this.view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  }

  /** The boxes in [start, end); `start` of each is its payload (after the header). Throws on any malformed size. */
  children(start: number, end: number, depth: number): Box[] {
    if (depth > MAX_DEPTH) throw new Error("depth");
    const out: Box[] = [];
    let pos = start;
    while (pos < end) {
      if (++this.boxes > MAX_BOXES || pos + 8 > end) throw new Error("boxes");
      let size = this.view.getUint32(pos);
      let header = 8;
      if (size === 1) {
        if (pos + 16 > end) throw new Error("size");
        const big = this.view.getBigUint64(pos + 8);
        if (big > BigInt(end - pos)) throw new Error("size");
        size = Number(big);
        header = 16;
      } else if (size === 0) {
        size = end - pos;
      }
      if (size < header || pos + size > end) throw new Error("size");
      out.push({ type: ascii(this.b, pos + 4, 4), start: pos + header, end: pos + size });
      pos += size;
    }
    return out;
  }
}

const find = (boxes: Box[], type: string) => boxes.find((x) => x.type === type);

function mp4DurationMs(b: Uint8Array): number | null {
  const m = new Mp4(b);
  const top = m.children(0, b.length, 0);
  if (top[0]?.type !== "ftyp") return null;
  const moov = find(top, "moov");
  if (!moov) return null;
  const inMoov = m.children(moov.start, moov.end, 1);
  const mvhd = find(inMoov, "mvhd");
  if (!mvhd) return null;
  const ms = mvhdMs(m, mvhd);
  if (ms === null) return null;
  const hasAac = inMoov.some((t) => t.type === "trak" && trakIsAac(m, t));
  return hasAac ? ms : null;
}

function mvhdMs(m: Mp4, box: Box): number | null {
  const v = m.view;
  if (box.end - box.start < 4) return null;
  const version = v.getUint8(box.start);
  let timescale: bigint;
  let duration: bigint;
  if (version === 0) {
    if (box.end - box.start < 20) return null;
    timescale = BigInt(v.getUint32(box.start + 12));
    duration = BigInt(v.getUint32(box.start + 16));
  } else if (version === 1) {
    if (box.end - box.start < 32) return null;
    timescale = BigInt(v.getUint32(box.start + 20));
    duration = v.getBigUint64(box.start + 24);
  } else return null;
  if (timescale === 0n || duration === 0n) return null;
  const ms = (duration * 1000n + timescale / 2n) / timescale;
  if (ms === 0n || ms > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(ms);
}

function trakIsAac(m: Mp4, trak: Box): boolean {
  const mdia = find(m.children(trak.start, trak.end, 2), "mdia");
  if (!mdia) return false;
  const inMdia = m.children(mdia.start, mdia.end, 3);
  const hdlr = find(inMdia, "hdlr");
  if (!hdlr || hdlr.end - hdlr.start < 12 || ascii(m.b, hdlr.start + 8, 4) !== "soun") return false;
  const minf = find(inMdia, "minf");
  if (!minf) return false;
  const stbl = find(m.children(minf.start, minf.end, 4), "stbl");
  if (!stbl) return false;
  const stsd = find(m.children(stbl.start, stbl.end, 5), "stsd");
  if (!stsd || stsd.end - stsd.start < 8) return false;
  const entries = m.children(stsd.start + 8, stsd.end, 6);
  return entries.some((e) => e.type === "mp4a" && mp4aIsAac(m, e));
}

function mp4aIsAac(m: Mp4, e: Box): boolean {
  if (e.end - e.start < 28) return false;
  const soundVersion = m.view.getUint16(e.start + 8);
  const skip = soundVersion === 1 ? 44 : soundVersion === 2 ? 64 : 28;
  if (e.start + skip > e.end) return false;
  const esds = find(m.children(e.start + skip, e.end, 7), "esds");
  return esds !== undefined && esdsIsAac(m.b, esds.start + 4, esds.end);
}

/** Reads a descriptor tag and its expandable length; null when truncated. */
function descriptor(b: Uint8Array, at: number, end: number) {
  if (at >= end) return null;
  const tag = b[at];
  let size = 0;
  let p = at + 1;
  for (let i = 0; i < 4; i++) {
    if (p >= end) return null;
    const c = b[p++];
    size = (size << 7) | (c & 0x7f);
    if (!(c & 0x80)) return { tag, size, body: p };
  }
  return null;
}

function esdsIsAac(b: Uint8Array, start: number, end: number): boolean {
  const es = descriptor(b, start, end);
  if (!es || es.tag !== 0x03 || es.body + 3 > end) return false;
  const flags = b[es.body + 2];
  let p = es.body + 3;
  if (flags & 0x80) p += 2;
  if (flags & 0x40) p += 1 + (b[p] ?? 0);
  if (flags & 0x20) p += 2;
  const dc = descriptor(b, p, end);
  if (!dc || dc.tag !== 0x04 || dc.body >= end) return false;
  return AAC_OTI.has(b[dc.body]);
}
