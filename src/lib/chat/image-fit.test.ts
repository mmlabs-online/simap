import { describe, expect, it, vi } from "vitest";
import { JPEG_QUALITIES } from "@/lib/photo-crop";
import { fitChatImage, fitLongEdge, fitSize, thumbBox, thumbSize } from "./image-fit";

const bytes = (n: number) => new Uint8Array(n);
const MB = 1_048_576;

describe("fitSize", () => {
  it("scales the long edge to 1600 and never upscales", () => {
    expect(fitSize(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitSize(3000, 4000)).toEqual({ width: 1200, height: 1600 });
    expect(fitSize(1000, 500)).toEqual({ width: 1000, height: 500 });
  });
  it("keeps each side at least 1", () => {
    expect(fitSize(1, 5000)).toEqual({ width: 1, height: 1600 });
  });
});

describe("thumbSize", () => {
  it("fits 240 x 240 with the aspect kept", () => {
    expect(thumbSize(480, 240)).toEqual({ width: 240, height: 120 });
    expect(thumbSize(100, 50)).toEqual({ width: 100, height: 50 });
    expect(thumbSize(300, 3000)).toEqual({ width: 24, height: 240 });
    expect(thumbSize(1, 5000)).toEqual({ width: 1, height: 240 });
  });
});

describe("thumbBox", () => {
  it("gives the capped width and the capped aspect ratio", () => {
    expect(thumbBox(480, 240)).toEqual({ width: 240, aspectRatio: "240 / 120" });
    expect(thumbBox(100, 50)).toEqual({ width: 100, aspectRatio: "100 / 50" });
    expect(thumbBox(300, 3000)).toEqual({ width: 24, aspectRatio: "24 / 240" });
    expect(thumbBox(1, 5000)).toEqual({ width: 1, aspectRatio: "1 / 240" });
    expect(thumbBox(240, 240)).toEqual({ width: 240, aspectRatio: "240 / 240" });
  });
});

describe("fitLongEdge", () => {
  it("uses the given max", () => {
    expect(fitLongEdge(4096, 1024, 2048)).toEqual({ width: 2048, height: 512 });
    expect(fitLongEdge(800, 600, 2048)).toEqual({ width: 800, height: 600 });
  });
});

describe("fitChatImage", () => {
  it("uses a PNG that fits, exactly at 1 MB", async () => {
    const encode = vi.fn(async () => bytes(MB));
    expect(await fitChatImage(encode)).toMatchObject({ ok: true, mime: "image/png" });
    expect(encode).toHaveBeenCalledTimes(1);
  });
  it("falls back to the JPEG ladder in order", async () => {
    const encode = vi.fn(async (type: string, q?: number) =>
      bytes(type === "png" || q! > 0.7 ? MB + 1 : 10),
    );
    const r = await fitChatImage(encode);
    expect(r).toMatchObject({ ok: true, mime: "image/jpeg" });
    expect(encode.mock.calls.map((c) => c[1])).toEqual([undefined, ...JPEG_QUALITIES.slice(0, 4)]);
  });
  it("refuses with image_too_large after at most 8 encodes", async () => {
    const encode = vi.fn(async () => bytes(MB + 1));
    expect(await fitChatImage(encode)).toEqual({ ok: false, code: "image_too_large" });
    expect(encode).toHaveBeenCalledTimes(8);
  });
  it("an encoder that returns null is image_invalid", async () => {
    expect(await fitChatImage(async () => null)).toEqual({ ok: false, code: "image_invalid" });
  });
});
