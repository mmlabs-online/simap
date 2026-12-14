import { describe, expect, it, vi } from "vitest";
import { JPEG_QUALITIES } from "@/lib/photo-crop";
import { jpegOf, pngOf } from "@/test/photo-fixtures";
import type { ChatImageConverter, ChatImageSource } from "../checkin/chat-image-canvas";
import { apiErrorMessage } from "../copy/api";
import { planImageCopy } from "../copy/plan-image";
import { planImageErrorMessage, preparePlanImage } from "./prepare";

const MAX = 2_097_152;

function fake(
  width: number,
  height: number,
  encode: (type: "png" | "jpeg", q?: number) => Promise<Uint8Array | null>,
) {
  const close = vi.fn();
  const enc = vi.fn(encode);
  const render = vi.fn(async () => ({ encode: enc }));
  const source: ChatImageSource = { width, height, close, render };
  const decode = vi.fn(async () => source);
  const converter: ChatImageConverter = { decode };
  return { converter, decode, render, enc, close };
}
const file = (type = "image/png", n = 10) => new Blob([new Uint8Array(n)], { type });

describe("preparePlanImage", () => {
  it("keeps PNG when it fits in 2 MB", async () => {
    const f = fake(4096, 1024, async () => pngOf(2048, 512, { padTo: MAX }));
    const r = await preparePlanImage(file(), f.converter);
    expect(r).toMatchObject({ ok: true, mime: "image/png", width: 2048, height: 512 });
    expect(f.render).toHaveBeenCalledWith(2048, 512);
    expect(f.enc).toHaveBeenCalledTimes(1);
  });
  it("falls back to the JPEG ladder when the PNG is over 2,097,152 bytes", async () => {
    const f = fake(800, 600, async (type) =>
      type === "png" ? pngOf(800, 600, { padTo: MAX + 1 }) : jpegOf(800, 600),
    );
    const r = await preparePlanImage(file("image/jpeg"), f.converter);
    expect(r).toMatchObject({ ok: true, mime: "image/jpeg", width: 800, height: 600 });
    expect(f.enc.mock.calls.map((c) => c[1])).toEqual([undefined, JPEG_QUALITIES[0]]);
  });
  it("image_too_large when every JPEG step is still too big", async () => {
    const f = fake(800, 600, async () => new Uint8Array(MAX + 1));
    expect(await preparePlanImage(file(), f.converter)).toEqual({
      ok: false,
      code: "image_too_large",
    });
  });
  it("image_invalid for a WebP/GIF/PDF file type, an undecodable file or a failed encode", async () => {
    const f = fake(10, 10, async () => pngOf(10, 10));
    for (const t of ["image/webp", "image/gif", "application/pdf", ""]) {
      expect(await preparePlanImage(file(t), f.converter)).toEqual({
        ok: false,
        code: "image_invalid",
      });
    }
    expect(f.decode).not.toHaveBeenCalled();
    const none: ChatImageConverter = { decode: async () => null };
    expect(await preparePlanImage(file(), none)).toMatchObject({ code: "image_invalid" });
    const bad = fake(10, 10, async () => null);
    expect(await preparePlanImage(file(), bad.converter)).toMatchObject({
      code: "image_invalid",
    });
  });
  it("image_too_large for an input over PHOTO_INPUT_LIMITS (20 MB or 50 MP) without decoding", async () => {
    const f = fake(10, 10, async () => pngOf(10, 10));
    const big = new Blob([new Uint8Array(20 * 1024 * 1024 + 1)], { type: "image/png" });
    expect(await preparePlanImage(big, f.converter)).toEqual({
      ok: false,
      code: "image_too_large",
    });
    expect(f.decode).not.toHaveBeenCalled();
    const mp = fake(8000, 8000, async () => pngOf(10, 10));
    expect(await preparePlanImage(file(), mp.converter)).toMatchObject({
      code: "image_too_large",
    });
    expect(mp.render).not.toHaveBeenCalled();
    expect(mp.close).toHaveBeenCalled();
  });
  it("re-checks the output with validateStaticImage and closes the source", async () => {
    const f = fake(10, 10, async () => new Uint8Array([1, 2, 3]));
    expect(await preparePlanImage(file(), f.converter)).toEqual({
      ok: false,
      code: "image_invalid",
    });
    expect(f.close).toHaveBeenCalledTimes(1);
  });
});

describe("planImageErrorMessage", () => {
  it("maps image_too_large / image_invalid to plan copy, others to apiErrorMessage", () => {
    expect(planImageErrorMessage("image_too_large")).toBe(planImageCopy.errors.image_too_large);
    expect(planImageErrorMessage("image_invalid")).toBe(planImageCopy.errors.image_invalid);
    expect(planImageErrorMessage("unavailable")).toBe(apiErrorMessage("unavailable"));
  });
});
