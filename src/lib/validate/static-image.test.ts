import { describe, expect, it } from "vitest";
import { EOI, SCAN, SOI, bytesOf, jpegOf, pngChunk, pngOf, sofSeg } from "@/test/photo-fixtures";
import { validateStaticImage, type StaticImageMime } from "./static-image";

const LIMITS = { maxBytes: 4096, maxPx: 100 };
const text = (s: string) => new TextEncoder().encode(s);
const has = (b: Uint8Array, s: string) => Buffer.from(b).includes(Buffer.from(s));
const code = (b: Uint8Array, mime: StaticImageMime, limits = LIMITS) => {
  const r = validateStaticImage(b, mime, limits);
  return r.ok ? "ok" : r.code;
};

describe("validateStaticImage", () => {
  it("accepts PNG and JPEG under the given limits and returns mime and dimensions", () => {
    expect(validateStaticImage(pngOf(30, 20), "image/png", LIMITS)).toMatchObject({
      ok: true,
      mime: "image/png",
      width: 30,
      height: 20,
    });
    expect(validateStaticImage(jpegOf(12, 40), "image/jpeg", LIMITS)).toMatchObject({
      ok: true,
      mime: "image/jpeg",
      width: 12,
      height: 40,
    });
  });

  it("maxBytes boundary: equal is accepted, one more is image_too_large", () => {
    const png = pngOf(8, 8, { padTo: LIMITS.maxBytes });
    expect(png.length).toBe(LIMITS.maxBytes);
    expect(code(png, "image/png")).toBe("ok");
    expect(code(new Uint8Array(LIMITS.maxBytes + 1), "image/png")).toBe("image_too_large");
  });

  it("maxPx boundary on each side", () => {
    const big = { maxBytes: 1 << 20, maxPx: 2048 };
    expect(code(pngOf(2048, 1), "image/png", big)).toBe("ok");
    expect(code(pngOf(1, 2048), "image/png", big)).toBe("ok");
    expect(code(pngOf(2049, 1), "image/png", big)).toBe("image_too_large");
    expect(code(pngOf(1, 2049), "image/png", big)).toBe("image_too_large");
    expect(code(jpegOf(2049, 1), "image/jpeg", big)).toBe("image_too_large");
    expect(code(pngOf(101, 1), "image/png")).toBe("image_too_large");
  });

  it("refuses APNG, other types, a mismatched declared type and a truncated header", () => {
    const apng = pngOf(8, 8, { before: [pngChunk("acTL", new Uint8Array(8))] });
    expect(code(apng, "image/png")).toBe("image_invalid");
    expect(code(text("GIF89a......"), "image/png")).toBe("image_invalid");
    expect(code(text("RIFF....WEBPVP8 "), "image/jpeg")).toBe("image_invalid");
    expect(code(jpegOf(8, 8), "image/png")).toBe("image_invalid");
    expect(code(pngOf(8, 8), "image/jpeg")).toBe("image_invalid");
    expect(code(pngOf(8, 8).subarray(0, 12), "image/png")).toBe("image_invalid");
    expect(code(bytesOf([SOI, sofSeg(5, 0), SCAN, EOI]), "image/jpeg")).toBe("image_invalid");
  });

  it("strips EXIF, GPS and comments and keeps the dimensions", () => {
    const j = validateStaticImage(
      jpegOf(16, 16, { app0: true, exif: "GPS 10.8N", com: "camera" }),
      "image/jpeg",
      LIMITS,
    );
    if (!j.ok) throw new Error("expected ok");
    expect(has(j.bytes, "GPS")).toBe(false);
    expect(has(j.bytes, "camera")).toBe(false);
    const p = validateStaticImage(
      pngOf(16, 12, {
        before: [pngChunk("eXIf", text("GPS")), pngChunk("tEXt", text("Comment\0secret"))],
      }),
      "image/png",
      LIMITS,
    );
    if (!p.ok) throw new Error("expected ok");
    expect(has(p.bytes, "tEXt")).toBe(false);
    expect(has(p.bytes, "secret")).toBe(false);
    expect(p).toMatchObject({ width: 16, height: 12 });
  });
});

describe("strip determinism (SIM-119.7b binds the run's image_sha256 to the stored bytes)", () => {
  it("the same input gives identical stripped bytes", () => {
    const cases: [Uint8Array, StaticImageMime][] = [
      [pngOf(16, 16), "image/png"],
      [jpegOf(16, 16, { app0: true, exif: "GPS 10.8N", com: "camera" }), "image/jpeg"],
    ];
    for (const [input, mime] of cases) {
      const a = validateStaticImage(input, mime, LIMITS);
      const b = validateStaticImage(new Uint8Array(input), mime, LIMITS);
      expect(a.ok && b.ok && Buffer.from(a.bytes).equals(Buffer.from(b.bytes))).toBe(true);
      const again = a.ok ? validateStaticImage(a.bytes, mime, LIMITS) : a;
      expect(again.ok && a.ok && Buffer.from(again.bytes).equals(Buffer.from(a.bytes))).toBe(true);
    }
  });
});
