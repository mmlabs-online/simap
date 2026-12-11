import { describe, expect, it } from "vitest";
import {
  EOI,
  SCAN,
  SOI,
  bytesOf,
  jpegOf,
  pngChunk,
  pngOf,
  seg,
  sofSeg,
} from "@/test/photo-fixtures";
import { CHAT_IMAGE_LIMITS, parseChatImageQuery, validateChatImage } from "./chat-image";

const text = (s: string) => new TextEncoder().encode(s);
const has = (b: Uint8Array, s: string) => Buffer.from(b).includes(Buffer.from(s));
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
const code = (b: Uint8Array, mime: "image/png" | "image/jpeg") => {
  const r = validateChatImage(b, mime);
  return r.ok ? "ok" : r.code;
};

describe("validateChatImage", () => {
  it("accepts a minimal static PNG and a baseline JPEG; returns mime, width, height", () => {
    const p = validateChatImage(pngOf(30, 20), "image/png");
    expect(p).toMatchObject({ ok: true, mime: "image/png", width: 30, height: 20 });
    const j = validateChatImage(jpegOf(40, 50), "image/jpeg");
    expect(j).toMatchObject({ ok: true, mime: "image/jpeg", width: 40, height: 50 });
  });

  it("refuses WebP, GIF and APNG (acTL) as image_invalid", () => {
    const apng = pngOf(8, 8, { before: [pngChunk("acTL", new Uint8Array(8))] });
    expect(code(text("RIFF\0\0\0\0WEBPVP8 "), "image/png")).toBe("image_invalid");
    expect(code(text("RIFF\0\0\0\0WEBPVP8 "), "image/jpeg")).toBe("image_invalid");
    expect(code(text("GIF89a......"), "image/png")).toBe("image_invalid");
    expect(code(text("GIF89a......"), "image/jpeg")).toBe("image_invalid");
    expect(code(apng, "image/png")).toBe("image_invalid");
  });

  it("refuses declared image/png with JPEG bytes and declared image/jpeg with PNG bytes", () => {
    expect(code(jpegOf(8, 8), "image/png")).toBe("image_invalid");
    expect(code(pngOf(8, 8), "image/jpeg")).toBe("image_invalid");
  });

  it("refuses an empty body, a truncated header, a bad CRC and a trailing byte after IEND / EOI", () => {
    const png = pngOf(8, 8);
    const jpg = jpegOf(8, 8);
    expect(code(new Uint8Array(0), "image/png")).toBe("image_invalid");
    expect(code(png.subarray(0, 20), "image/png")).toBe("image_invalid");
    expect(code(jpg.subarray(0, 6), "image/jpeg")).toBe("image_invalid");
    const crc = png.slice();
    crc[20] ^= 0xff; // inside IHDR data
    expect(code(crc, "image/png")).toBe("image_invalid");
    expect(code(bytesOf([png, new Uint8Array([0])]), "image/png")).toBe("image_invalid");
    expect(code(bytesOf([jpg, new Uint8Array([0])]), "image/jpeg")).toBe("image_invalid");
  });

  it("2048 x 1 and 1 x 2048 ok; 2049 on either side image_too_large; PNG width 0 image_invalid", () => {
    expect(code(pngOf(2048, 1), "image/png")).toBe("ok");
    expect(code(pngOf(1, 2048), "image/png")).toBe("ok");
    expect(code(jpegOf(2048, 1), "image/jpeg")).toBe("ok");
    expect(code(pngOf(2049, 1), "image/png")).toBe("image_too_large");
    expect(code(pngOf(1, 2049), "image/png")).toBe("image_too_large");
    expect(code(jpegOf(2049, 1), "image/jpeg")).toBe("image_too_large");
    expect(code(jpegOf(1, 2049), "image/jpeg")).toBe("image_too_large");
    expect(code(pngOf(0, 5), "image/png")).toBe("image_invalid");
    expect(code(bytesOf([SOI, sofSeg(5, 0), SCAN, EOI]), "image/jpeg")).toBe("image_invalid");
  });

  it("over 1,048,576 bytes is image_too_large before parsing; exactly 1,048,576 is accepted", () => {
    const max = CHAT_IMAGE_LIMITS.maxBytes;
    expect(code(new Uint8Array(max + 1), "image/png")).toBe("image_too_large");
    expect(code(new Uint8Array(max + 1), "image/jpeg")).toBe("image_too_large");
    const png = pngOf(8, 8, { padTo: max });
    expect(png.length).toBe(max);
    expect(code(png, "image/png")).toBe("ok");
    const jpg = jpegOf(8, 8, { padTo: max });
    expect(jpg.length).toBe(max);
    expect(code(jpg, "image/jpeg")).toBe("ok");
  });

  it("strips JPEG APP1 Exif, APP1 XMP, APP13 and COM; keeps APP0 and APP2 (photo parsers' strip)", () => {
    const xmp = seg(0xe1, text("http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>"));
    const icc = seg(0xe2, text("ICC_PROFILE\0\0\x01\x01"));
    const base = jpegOf(16, 16, { app0: true, exif: "GPS 10.8N", iptc: true, com: "camera" });
    // insert XMP and ICC right after SOI
    const withXmp = bytesOf([SOI, xmp, icc, base.subarray(2)]);
    expect(has(withXmp, "GPS")).toBe(true);
    const r = validateChatImage(withXmp, "image/jpeg");
    if (!r.ok) throw new Error("expected ok");
    for (const s of ["GPS", "Exif", "xmpmeta", "Photoshop", "camera"])
      expect(has(r.bytes, s)).toBe(false);
    expect(has(r.bytes, "JFIF")).toBe(true);
    expect(has(r.bytes, "ICC_PROFILE")).toBe(true);
  });

  it("strips PNG tEXt, zTXt, iTXt, eXIf and tIME; keeps iCCP (photo parsers' strip)", () => {
    const meta = pngOf(16, 16, {
      before: [
        pngChunk("eXIf", text("GPS")),
        pngChunk("tEXt", text("Comment\0secret")),
        pngChunk("zTXt", text("zzzz")),
        pngChunk("iTXt", text("iiii")),
        pngChunk("tIME", new Uint8Array(7)),
        pngChunk("iCCP", text("icc\0\0")),
      ],
    });
    const r = validateChatImage(meta, "image/png");
    if (!r.ok) throw new Error("expected ok");
    for (const s of ["eXIf", "tEXt", "zTXt", "iTXt", "tIME", "GPS", "secret"]) {
      expect(has(r.bytes, s)).toBe(false);
    }
    expect(has(r.bytes, "iCCP")).toBe(true);
  });

  it("stripped output re-parses with the same dimensions; stripping twice is identical", () => {
    const first = validateChatImage(
      jpegOf(33, 21, { app0: true, exif: "GPS", com: "c" }),
      "image/jpeg",
    );
    if (!first.ok) throw new Error("expected ok");
    const second = validateChatImage(first.bytes, "image/jpeg");
    expect(second).toMatchObject({ ok: true, width: 33, height: 21 });
    expect(second.ok && hex(second.bytes)).toBe(hex(first.bytes));
    const p1 = validateChatImage(
      pngOf(9, 7, { before: [pngChunk("tEXt", text("a\0b"))] }),
      "image/png",
    );
    if (!p1.ok) throw new Error("expected ok");
    const p2 = validateChatImage(p1.bytes, "image/png");
    expect(p2.ok && hex(p2.bytes)).toBe(hex(p1.bytes));
  });
});

describe("parseChatImageQuery", () => {
  const ID = "5b0c9a4e-1f3d-4c6a-9d2e-7a8b1c2d3e4f";
  const q = (s: string) => parseChatImageQuery(new URLSearchParams(s));
  it("accepts one canonical requestId", () => {
    expect(q(`requestId=${ID}`)).toEqual({ ok: true, requestId: ID });
  });
  it("refuses missing, malformed, non-canonical, repeated and extra keys", () => {
    expect(q("")).toEqual({ ok: false });
    expect(q("requestId=nope")).toEqual({ ok: false });
    expect(q(`requestId=${ID.toUpperCase()}`)).toEqual({ ok: false });
    expect(q(`requestId=${ID}&requestId=${ID}`)).toEqual({ ok: false });
    expect(q(`requestId=${ID}&x=1`)).toEqual({ ok: false });
    expect(q(`other=${ID}`)).toEqual({ ok: false });
  });
});
