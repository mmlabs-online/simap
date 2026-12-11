import { deflateSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { apiErrorMessage } from "../copy/api";
import { chatErrorMessage, prepareChatImage } from "./chat-image";
import type { ChatImageConverter, ChatImageSource } from "./chat-image-canvas";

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
/** A real 8-bit RGBA PNG of w x h transparent pixels. */
function png(w: number, h: number): Uint8Array {
  const head = new Uint8Array(13);
  const v = new DataView(head.buffer);
  v.setUint32(0, w);
  v.setUint32(4, h);
  head.set([8, 6, 0, 0, 0], 8);
  const raw = new Uint8Array((w * 4 + 1) * h);
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", head),
    chunk("IDAT", new Uint8Array(deflateSync(raw))),
    chunk("IEND", new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function fake(width: number, height: number, bytes: Uint8Array | null) {
  const close = vi.fn();
  const encode = vi.fn(async () => bytes);
  const render = vi.fn(async () => ({ encode }));
  const source: ChatImageSource = { width, height, close, render };
  const decode = vi.fn(async () => source);
  const converter: ChatImageConverter = { decode };
  return { converter, decode, render, encode, close };
}
const file = (n = 10) => new Blob([new Uint8Array(n)]);

describe("prepareChatImage", () => {
  it("refuses an input over 20 MB before decoding", async () => {
    const f = fake(10, 10, png(2, 2));
    const big = { size: 20 * 1024 * 1024 + 1 } as Blob;
    expect(await prepareChatImage(big, f.converter)).toEqual({
      ok: false,
      code: "image_too_large",
    });
    expect(f.decode).not.toHaveBeenCalled();
  });
  it("refuses over 50 megapixels without rendering", async () => {
    const f = fake(10_000, 5_001, png(2, 2));
    expect(await prepareChatImage(file(), f.converter)).toEqual({
      ok: false,
      code: "image_too_large",
    });
    expect(f.render).not.toHaveBeenCalled();
    expect(f.close).toHaveBeenCalled();
  });
  it("a failed decode is image_invalid", async () => {
    const converter: ChatImageConverter = { decode: async () => null };
    expect(await prepareChatImage(file(), converter)).toEqual({
      ok: false,
      code: "image_invalid",
    });
  });
  it("renders at the fitted size and returns only encoder bytes", async () => {
    const f = fake(4000, 3000, png(3, 2));
    const r = await prepareChatImage(file(), f.converter);
    expect(f.render).toHaveBeenCalledWith(1600, 1200);
    expect(r).toMatchObject({ ok: true, mime: "image/png", width: 3, height: 2 });
    expect(f.close).toHaveBeenCalled();
  });
  it("re-checks the output with the validator", async () => {
    const f = fake(10, 10, new Uint8Array([1, 2, 3]));
    expect(await prepareChatImage(file(), f.converter)).toEqual({
      ok: false,
      code: "image_invalid",
    });
  });
  it("never throws", async () => {
    const converter: ChatImageConverter = {
      decode: async () => {
        throw new Error("boom");
      },
    };
    expect(await prepareChatImage(file(), converter)).toMatchObject({ ok: false });
  });
});

describe("chatErrorMessage", () => {
  it("uses chat copy for the two image codes and the API copy for the rest", () => {
    expect(chatErrorMessage("image_too_large")).toBe("This image is too large to send");
    expect(chatErrorMessage("image_invalid")).toBe("Only PNG or JPEG images can be sent");
    for (const c of ["too_many_images", "too_many_messages", "room_disabled", "chat_images_full"]) {
      expect(chatErrorMessage(c)).toBe(apiErrorMessage(c));
    }
    expect(chatErrorMessage("chat_images_full")).toBe(
      "This organisation's chat image space is full; older images free up within 7 days",
    );
  });
});
