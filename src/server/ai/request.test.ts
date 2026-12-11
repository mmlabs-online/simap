import { describe, expect, it, vi } from "vitest";
import { requestJson } from "./request";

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
