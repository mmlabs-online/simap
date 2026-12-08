import { describe, expect, it } from "vitest";
import { inspectAudio } from "./audio";

const cat = (...p: Uint8Array[]) => {
  const out = new Uint8Array(p.reduce((n, x) => n + x.length, 0));
  let at = 0;
  for (const x of p) {
    out.set(x, at);
    at += x.length;
  }
  return out;
};
const u32 = (n: number) =>
  Uint8Array.of((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
const str = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const zeros = (n: number) => new Uint8Array(n);

// ---- MP3 fixtures
const V1_KBPS = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const V2_KBPS = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
type FrameOpt = {
  ver?: 3 | 2 | 0;
  layer?: number;
  br?: number;
  sr?: number;
  pad?: number;
  body?: Uint8Array;
};
function mp3Frame(o: FrameOpt = {}): Uint8Array {
  const ver = o.ver ?? 3;
  const br = o.br ?? 9;
  const sr = o.sr ?? 0;
  const pad = o.pad ?? 0;
  const rate =
    ({ 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] } as const)[ver][
      sr
    ] ?? 44100;
  const kbps = (ver === 3 ? V1_KBPS : V2_KBPS)[br] ?? 128;
  const len = Math.floor(((ver === 3 ? 144000 : 72000) * kbps) / rate) + pad;
  const f = zeros(len);
  f[0] = 0xff;
  f[1] = 0xe0 | (ver << 3) | ((o.layer ?? 1) << 1) | 1;
  f[2] = (br << 4) | (sr << 2) | (pad << 1);
  f[3] = 0x00;
  if (o.body) f.set(o.body, 36);
  return f;
}
const frames = (n: number, o: FrameOpt = {}) =>
  cat(...Array.from({ length: n }, () => mp3Frame(o)));
const id3 = (size: number, flags = 0) =>
  cat(
    str("ID3"),
    Uint8Array.of(
      4,
      0,
      flags,
      (size >> 21) & 127,
      (size >> 14) & 127,
      (size >> 7) & 127,
      size & 127,
    ),
    zeros(size),
  );

describe("inspectAudio: MP3", () => {
  it("bare frame sync at offset 0, CBR, duration from frame scan", () => {
    const r = inspectAudio(frames(100));
    expect(r).toEqual({
      ok: true,
      format: "mp3",
      durationMs: Math.round((100 * 1152 * 1000) / 44100),
    });
  });

  it("ID3v2 tag skipped by its syncsafe size (incl. footer flag), frames after it accepted", () => {
    const want = Math.round((10 * 1152 * 1000) / 44100);
    expect(inspectAudio(cat(id3(300), frames(10)))).toMatchObject({ ok: true, durationMs: want });
    expect(inspectAudio(cat(id3(300, 0x10), zeros(10), frames(10)))).toMatchObject({
      ok: true,
      durationMs: want,
    });
  });

  it("ID3v2 size running past the body is audio_invalid", () => {
    const t = id3(5000);
    expect(inspectAudio(t.subarray(0, 100))).toEqual({ ok: false, code: "audio_invalid" });
    expect(
      inspectAudio(cat(str("ID3"), Uint8Array.of(4, 0, 0, 0x80, 0, 0, 0), frames(5))),
    ).toMatchObject({
      ok: false,
    });
  });

  it("VBR frames with varying bitrates sum per-frame samples", () => {
    const data = cat(
      mp3Frame({ br: 5 }),
      mp3Frame({ br: 9 }),
      mp3Frame({ br: 14 }),
      mp3Frame({ br: 3 }),
    );
    expect(inspectAudio(data)).toMatchObject({
      ok: true,
      durationMs: Math.round((4 * 1152 * 1000) / 44100),
    });
  });

  it("a forged Xing/Info frame count is ignored; the Xing frame itself is not counted", () => {
    const xing = mp3Frame({ body: cat(str("Xing"), u32(1), u32(0xffffff)) });
    const data = cat(xing, frames(10));
    expect(inspectAudio(data)).toMatchObject({
      ok: true,
      durationMs: Math.round((10 * 1152 * 1000) / 44100),
    });
    const info = mp3Frame({ body: cat(str("Info"), u32(1), u32(1)) });
    expect(inspectAudio(cat(info, frames(10)))).toMatchObject({
      durationMs: Math.round((10 * 1152 * 1000) / 44100),
    });
  });

  it("MPEG-2 and MPEG-2.5 layer III use 576 samples per frame", () => {
    expect(inspectAudio(frames(20, { ver: 2, br: 8, sr: 0 }))).toMatchObject({
      ok: true,
      durationMs: Math.round((20 * 576 * 1000) / 22050),
    });
    expect(inspectAudio(frames(20, { ver: 0, br: 8, sr: 2 }))).toMatchObject({
      ok: true,
      durationMs: Math.round((20 * 576 * 1000) / 8000),
    });
  });

  it("layer I/II, free-format bitrate, bitrate index 15 and sample-rate index 3 are audio_invalid", () => {
    const bad = { ok: false, code: "audio_invalid" };
    expect(inspectAudio(frames(5, { layer: 2 }))).toEqual(bad);
    expect(inspectAudio(frames(5, { layer: 3 }))).toEqual(bad);
    for (const o of [{ br: 0 }, { br: 15 }, { sr: 3 }]) {
      const f = mp3Frame();
      f[2] = ((o.br ?? 9) << 4) | ((o.sr ?? 0) << 2);
      expect(inspectAudio(cat(f, frames(5)))).toEqual(bad);
    }
  });

  it("fewer than 3 consecutive valid frames is audio_invalid; trailing ID3v1 or junk is ignored", () => {
    expect(inspectAudio(frames(2))).toMatchObject({ ok: false });
    expect(inspectAudio(cat(frames(2), zeros(500)))).toMatchObject({ ok: false });
    const tail = cat(str("TAG"), zeros(125));
    expect(inspectAudio(cat(frames(10), tail))).toMatchObject({
      ok: true,
      durationMs: Math.round((10 * 1152 * 1000) / 44100),
    });
  });
});

// ---- MP4 fixtures
const box = (type: string, ...p: Uint8Array[]) => {
  const body = cat(...p);
  return cat(u32(8 + body.length), str(type), body);
};
const full = (type: string, ...p: Uint8Array[]) => box(type, zeros(4), ...p);
const mvhd0 = (timescale: number, duration: number) =>
  full("mvhd", zeros(8), u32(timescale), u32(duration), zeros(80));
const mvhd1 = (timescale: number, duration: bigint) => {
  const d = new Uint8Array(8);
  new DataView(d.buffer).setBigUint64(0, duration);
  return box("mvhd", Uint8Array.of(1, 0, 0, 0), zeros(16), u32(timescale), d, zeros(80));
};
const esds = (oti: number) => {
  const dc = cat(Uint8Array.of(0x04, 13, oti, 0x15), zeros(11));
  const es = cat(Uint8Array.of(0x03, 3 + dc.length, 0, 1, 0), dc);
  return full("esds", es);
};
const mp4a = (...kids: Uint8Array[]) => box("mp4a", zeros(28), ...kids);
const audioTrak = (entry: Uint8Array, handler = "soun") =>
  box(
    "trak",
    box(
      "mdia",
      full("hdlr", zeros(4), str(handler), zeros(12)),
      box("minf", box("stbl", full("stsd", u32(1), entry))),
    ),
  );
const ftyp = box("ftyp", str("M4A "), zeros(4), str("M4A "));
const aacTrak = () => audioTrak(mp4a(esds(0x40)));
const m4a = (mvhd: Uint8Array, ...traks: Uint8Array[]) =>
  cat(ftyp, box("moov", mvhd, ...traks), box("mdat", zeros(16)));
const invalid = { ok: false, code: "audio_invalid" };

describe("inspectAudio: MP4", () => {
  it("ftyp + moov/mvhd v0 with a soun trak and mp4a/esds 0x40 is mp4, duration = duration/timescale", () => {
    expect(inspectAudio(m4a(mvhd0(1000, 12345), aacTrak()))).toEqual({
      ok: true,
      format: "mp4",
      durationMs: 12345,
    });
    expect(inspectAudio(m4a(mvhd0(44100, 441000), aacTrak()))).toMatchObject({ durationMs: 10000 });
  });

  it("mvhd v1 (64-bit duration) is read; a duration beyond MAX_SAFE_INTEGER ms is audio_invalid", () => {
    expect(inspectAudio(m4a(mvhd1(1000, 5_000_000_000n), aacTrak()))).toMatchObject({
      ok: true,
      durationMs: 5_000_000_000,
    });
    expect(inspectAudio(m4a(mvhd1(1, 1n << 62n), aacTrak()))).toEqual(invalid);
  });

  it("a video trak next to an audio trak is accepted; video-only, mp4a without esds, esds OTI not AAC are audio_invalid", () => {
    const video = audioTrak(box("avc1", zeros(78)), "vide");
    expect(inspectAudio(m4a(mvhd0(1000, 2000), video, aacTrak()))).toMatchObject({ ok: true });
    expect(inspectAudio(m4a(mvhd0(1000, 2000), video))).toEqual(invalid);
    expect(inspectAudio(m4a(mvhd0(1000, 2000), audioTrak(mp4a())))).toEqual(invalid);
    expect(inspectAudio(m4a(mvhd0(1000, 2000), audioTrak(mp4a(esds(0x6b)))))).toEqual(invalid);
    expect(inspectAudio(m4a(mvhd0(1000, 2000), audioTrak(mp4a(esds(0x69)))))).toEqual(invalid);
    expect(inspectAudio(m4a(mvhd0(1000, 2000), audioTrak(mp4a(esds(0x67)))))).toMatchObject({
      ok: true,
    });
  });

  it("missing moov, missing mvhd, timescale 0 and duration 0 are audio_invalid; no ftyp first is not mp4", () => {
    expect(inspectAudio(cat(ftyp, box("mdat", zeros(16))))).toEqual(invalid);
    expect(inspectAudio(cat(ftyp, box("moov", aacTrak())))).toEqual(invalid);
    expect(inspectAudio(m4a(mvhd0(0, 1000), aacTrak()))).toEqual(invalid);
    expect(inspectAudio(m4a(mvhd0(1000, 0), aacTrak()))).toEqual(invalid);
    expect(
      inspectAudio(cat(box("free", zeros(8)), ftyp, box("moov", mvhd0(1000, 5), aacTrak()))),
    ).toEqual(invalid);
  });

  it("box size 1 (largesize), size 0 (to end), size < 8, size past end, depth > 8 and > 10 000 boxes never throw", () => {
    // largesize: a 64-bit-sized moov
    const moovBody = cat(mvhd0(1000, 3000), aacTrak());
    const big = cat(
      u32(1),
      str("moov"),
      (() => {
        const d = new Uint8Array(8);
        new DataView(d.buffer).setBigUint64(0, BigInt(16 + moovBody.length));
        return d;
      })(),
      moovBody,
    );
    expect(inspectAudio(cat(ftyp, big))).toMatchObject({ ok: true, durationMs: 3000 });
    // size 0: the moov runs to the end
    expect(inspectAudio(cat(ftyp, u32(0), str("moov"), moovBody))).toMatchObject({ ok: true });
    // size < 8, past the end, largesize past the end
    expect(inspectAudio(cat(ftyp, u32(4), str("moov")))).toEqual(invalid);
    expect(inspectAudio(cat(ftyp, u32(9999), str("moov"), moovBody))).toEqual(invalid);
    expect(inspectAudio(cat(ftyp, u32(1), str("moov"), zeros(4), u32(0xffffffff)))).toEqual(
      invalid,
    );
    // depth
    let deep: Uint8Array = zeros(8);
    for (let i = 0; i < 12; i++) deep = box("moov", deep);
    expect(inspectAudio(cat(ftyp, deep))).toEqual(invalid);
    // many boxes
    const many = cat(...Array.from({ length: 10_100 }, () => box("free")));
    expect(inspectAudio(cat(ftyp, many, box("moov", mvhd0(1000, 5), aacTrak())))).toEqual(invalid);
  });
});

describe("inspectAudio: robustness", () => {
  it("random bytes, empty input and 3-byte input are audio_invalid and never throw", () => {
    expect(inspectAudio(new Uint8Array())).toEqual(invalid);
    expect(inspectAudio(Uint8Array.of(0xff, 0xfb, 0x90))).toEqual(invalid);
    let seed = 1;
    for (let i = 0; i < 200; i++) {
      const b = new Uint8Array(64 + (i % 200));
      for (let j = 0; j < b.length; j++) {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        b[j] = seed >> 16;
      }
      if (i % 3 === 0) b.set(str("ftyp"), 4);
      expect(() => inspectAudio(b)).not.toThrow();
      expect(inspectAudio(b).ok).toBe(false);
    }
  });
});
