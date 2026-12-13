import { describe, expect, it, vi } from "vitest";
import {
  assertGenerateRequest,
  clampTimeoutMs,
  isImageRefusal,
  MAX_IMAGE_BYTES,
  requestJson,
  resolveTimeoutMs,
} from "./request";

const O = { timeoutMs: 1000, maxBytes: 100 };
const j = (b: unknown, init?: ResponseInit) => new Response(JSON.stringify(b), init);

describe("requestJson", () => {
  it("passes redirect error, no-store and a signal; parses JSON", async () => {
    const f = vi.fn<typeof fetch>(async () => j({ a: 1 }, { status: 201 }));
    const r = await requestJson(f, "https://x.test/", { method: "POST" }, O);
    expect(r).toEqual({ kind: "response", status: 201, json: { a: 1 } });
    const init = f.mock.calls[0]![1]!;
    expect(init.redirect).toBe("error");
    expect(init.cache).toBe("no-store");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
  it("non-JSON body gives json undefined", async () => {
    const f = vi.fn<typeof fetch>(async () => new Response("<html>"));
    expect(await requestJson(f, "https://x.test/", {}, O)).toEqual({
      kind: "response",
      status: 200,
      json: undefined,
    });
  });
  const waiting = () =>
    vi.fn<typeof fetch>(
      (_u, init) =>
        new Promise((_res, rej) => {
          init!.signal!.addEventListener("abort", () => rej(init!.signal!.reason));
        }),
    );
  it("timeout", async () => {
    expect(await requestJson(waiting(), "https://x.test/", {}, { ...O, timeoutMs: 5 })).toEqual({
      kind: "failed",
      reason: "timeout",
    });
  });
  it("caller abort", async () => {
    const c = new AbortController();
    const p = requestJson(waiting(), "https://x.test/", {}, { ...O, signal: c.signal });
    c.abort();
    expect(await p).toEqual({ kind: "failed", reason: "aborted" });
  });
  it("network error carries no message", async () => {
    const f = vi.fn<typeof fetch>(async () => {
      throw new TypeError("secret https://x.test/?key=SENTINEL");
    });
    const r = await requestJson(f, "https://x.test/", {}, O);
    expect(r).toEqual({ kind: "failed", reason: "network" });
  });
  it("content-length over cap is too_large without reading", async () => {
    const res = new Response("x", { headers: { "content-length": "101" } });
    const f = vi.fn<typeof fetch>(async () => res);
    expect(await requestJson(f, "https://x.test/", {}, O)).toEqual({
      kind: "failed",
      reason: "too_large",
    });
  });
  it("streamed body over cap is too_large and cancelled", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        c.enqueue(new Uint8Array(60));
      },
      cancel,
    });
    const f = vi.fn<typeof fetch>(async () => new Response(body));
    expect(await requestJson(f, "https://x.test/", {}, O)).toEqual({
      kind: "failed",
      reason: "too_large",
    });
    expect(cancel).toHaveBeenCalled();
  });
  it("oversize error body keeps the status", async () => {
    const f = vi.fn<typeof fetch>(async () => new Response("x".repeat(20_000), { status: 500 }));
    expect(await requestJson(f, "https://x.test/", {}, { ...O, maxBytes: 1e6 })).toEqual({
      kind: "response",
      status: 500,
      json: undefined,
    });
  });
});

describe("timeout bounds", () => {
  const ok = () => vi.fn<typeof fetch>(async () => j({ a: 1 }));
  it.each([NaN, -5, 0, Infinity, -Infinity, 1e12])(
    "requestJson does not throw for %s",
    async (t) => {
      expect(await requestJson(ok(), "https://x.test/", {}, { ...O, timeoutMs: t })).toEqual({
        kind: "response",
        status: 200,
        json: { a: 1 },
      });
    },
  );
  it("clampTimeoutMs", () => {
    expect(clampTimeoutMs(NaN, 7)).toBe(7);
    expect(clampTimeoutMs("x", 7)).toBe(7);
    expect(clampTimeoutMs(-5, 7)).toBe(1);
    expect(clampTimeoutMs(0.4, 7)).toBe(1);
    expect(clampTimeoutMs(Infinity, 7)).toBe(120_000);
    expect(clampTimeoutMs(1e12, 7)).toBe(120_000);
    expect(clampTimeoutMs(1500.9, 7)).toBe(1500);
  });
  it("resolveTimeoutMs clamps deps timeouts and falls back to the default", () => {
    expect(resolveTimeoutMs({ timeouts: { list: NaN } } as never, "list")).toBe(15_000);
    expect(resolveTimeoutMs({ timeouts: { list: 1e9 } } as never, "list")).toBe(120_000);
    expect(resolveTimeoutMs({ timeouts: { list: -1 } } as never, "list")).toBe(1);
    expect(resolveTimeoutMs({} as never, "generate")).toBe(60_000);
    expect(resolveTimeoutMs({} as never, "generate", 5)).toBe(5);
  });
  it.each([NaN, -1, 0, 1.5, Infinity, 120_001])(
    "assertGenerateRequest refuses timeoutMs %s",
    (t) => {
      const req = {
        schema: { type: "object", properties: {}, additionalProperties: false },
        maxOutputTokens: 10,
        timeoutMs: t,
      };
      expect(() => assertGenerateRequest(req as never)).toThrow(/timeoutMs/);
    },
  );
});

describe("assertGenerateRequest image", () => {
  const base = {
    schema: { type: "object", properties: {}, additionalProperties: false },
    maxOutputTokens: 10,
  };
  const img = (o: unknown) => ({ ...base, image: o }) as never;
  const bytes = new Uint8Array([9, 8, 7]);
  it("accepts png and jpeg", () => {
    for (const mediaType of ["image/png", "image/jpeg"]) {
      expect(() => assertGenerateRequest(img({ mediaType, bytes }))).not.toThrow();
    }
  });
  it.each([
    ["gif", { mediaType: "image/gif", bytes }],
    ["webp", { mediaType: "image/webp", bytes }],
    [
      "array of two",
      [
        { mediaType: "image/png", bytes },
        { mediaType: "image/png", bytes },
      ],
    ],
    ["empty", { mediaType: "image/png", bytes: new Uint8Array(0) }],
    ["oversize", { mediaType: "image/png", bytes: new Uint8Array(MAX_IMAGE_BYTES + 1) }],
    ["not Uint8Array", { mediaType: "image/png", bytes: "QUJD" }],
    ["null", null],
  ])("throws for %s without echoing bytes", (_n, v) => {
    let msg = "";
    try {
      assertGenerateRequest(img(v));
    } catch (e) {
      msg = (e as Error).message;
    }
    expect(msg).toMatch(/^AI image/);
    expect(msg).not.toContain("QUJD");
    expect(msg).not.toContain("9,8,7");
  });
});

describe("isImageRefusal", () => {
  const e = (message: unknown) => ({ error: { message } });
  it.each([
    "This model does not support image input.",
    "Image input modality is not enabled for models/x",
    "Vision is not supported by this model",
    "unsupported modality: image",
  ])("true for %s", (m) => expect(isImageRefusal(400, e(m))).toBe(true));
  it.each(["invalid image data", "max_tokens is too large", "Invalid JSON payload", ""])(
    "false for %s",
    (m) => expect(isImageRefusal(400, e(m))).toBe(false),
  );
  it("false for other status or non-object bodies", () => {
    expect(isImageRefusal(500, e("does not support image input"))).toBe(false);
    for (const b of [undefined, null, "x", 5, [], { error: "does not support image" }]) {
      expect(isImageRefusal(400, b)).toBe(false);
    }
  });
});
