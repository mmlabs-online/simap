import { describe, expect, it } from "vitest";
import type { ApiFetch } from "@/lib/api/fetch";
import { StreamUnavailableError, type EventsSink } from "./client";
import { openEventStream } from "./open-stream";
import { memberKindOf } from "./signal";

const enc = new TextEncoder();

function bodyOf(chunks: string[], close = true) {
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (const ch of chunks) c.enqueue(enc.encode(ch));
      if (close) c.close();
    },
    cancel() {
      cancelled = true;
    },
  });
  return { body, cancelled: () => cancelled };
}

function sinkOf() {
  const log: string[] = [];
  const sink: EventsSink<"notification"> = {
    onReady: () => void log.push("ready"),
    onSignal: (k) => void log.push(`signal:${k}`),
    onBytes: () => void log.push("bytes"),
  };
  return { sink, log };
}

const fetchOf = (res: Response, seen: { url?: string; init?: RequestInit } = {}) =>
  ((url: string, init?: RequestInit) => {
    seen.url = url;
    seen.init = init;
    return Promise.resolve(res);
  }) as unknown as ApiFetch;

const open = (apiFetch: ApiFetch, stopOn404 = false) =>
  openEventStream({ apiFetch, url: "/api/me/events", parseKind: memberKindOf, stopOn404 });

describe("openEventStream", () => {
  it("dispatches ready and notification signals, also split across chunks", async () => {
    const { body } = bodyOf([
      "event: ready\ndata: {}\n\nevent: sig",
      'nal\ndata: {"kind":"noti',
      'fication"}\n\n',
    ]);
    const { sink, log } = sinkOf();
    await open(fetchOf(new Response(body, { status: 200 })))(new AbortController().signal, sink);
    expect(log.filter((l) => l !== "bytes")).toEqual(["ready", "signal:notification"]);
  });

  it("a ping-only chunk calls onBytes and nothing else", async () => {
    const { body } = bodyOf([": ping\n\n"]);
    const { sink, log } = sinkOf();
    await open(fetchOf(new Response(body, { status: 200 })))(new AbortController().signal, sink);
    expect(log.length).toBeGreaterThan(0);
    expect(log.every((l) => l === "bytes")).toBe(true);
  });

  it("unknown kind, malformed data and unknown event names are dropped", async () => {
    const { body } = bodyOf([
      'event: signal\ndata: {"kind":"presence"}\n\n',
      "event: signal\ndata: nope\n\n",
      'event: other\ndata: {"kind":"notification"}\n\n',
    ]);
    const { sink, log } = sinkOf();
    await open(fetchOf(new Response(body, { status: 200 })))(new AbortController().signal, sink);
    expect(log.filter((l) => l !== "bytes")).toEqual([]);
  });

  it("404 throws StreamUnavailableError only when stopOn404; otherwise Error('events_404')", async () => {
    const mk = () => fetchOf(new Response("{}", { status: 404 }));
    const { sink } = sinkOf();
    await expect(open(mk(), true)(new AbortController().signal, sink)).rejects.toBeInstanceOf(
      StreamUnavailableError,
    );
    const err = await open(mk(), false)(new AbortController().signal, sink).catch((e) => e);
    expect(err).not.toBeInstanceOf(StreamUnavailableError);
    expect(err.message).toBe("events_404");
  });

  it("503 and a 200 without body throw a plain Error and cancel the body", async () => {
    const { sink } = sinkOf();
    const b = bodyOf([], false);
    const err = await open(fetchOf(new Response(b.body, { status: 503 })), true)(
      new AbortController().signal,
      sink,
    ).catch((e) => e);
    expect(err).not.toBeInstanceOf(StreamUnavailableError);
    expect(err.message).toBe("events_503");
    await new Promise((r) => setTimeout(r, 0));
    expect(b.cancelled()).toBe(true);
    const nobody = await open(fetchOf(new Response(null, { status: 200 })))(
      new AbortController().signal,
      sink,
    ).catch((e) => e);
    expect(nobody.message).toBe("events_200");
  });

  it("sends Accept: text/event-stream and the abort signal; a clean end resolves", async () => {
    const seen: { url?: string; init?: RequestInit } = {};
    const { body } = bodyOf([]);
    const ac = new AbortController();
    const { sink } = sinkOf();
    await expect(
      open(fetchOf(new Response(body, { status: 200 }), seen))(ac.signal, sink),
    ).resolves.toBeUndefined();
    expect(seen.url).toBe("/api/me/events");
    expect(seen.init?.signal).toBe(ac.signal);
    expect(seen.init?.headers).toEqual({ Accept: "text/event-stream" });
  });
});
