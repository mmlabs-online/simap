import { describe, expect, it, vi } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { createRoomMusicApi } from "./room-music-api";

const fx = (f: (url: string, init?: RequestInit) => Promise<Response>) =>
  vi.fn(f) as unknown as ApiFetch & ReturnType<typeof vi.fn>;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const state = {
  roomId: "r1",
  source: "jukebox",
  hasJukebox: true,
  status: "playing",
  track: { id: "t1", title: "T", artist: null, durationMs: 1000 },
  startedAtMs: 1,
  pausedOffsetMs: null,
  serverTimeMs: 5,
  playlist: [],
};
const clock = () => {
  let t = 100;
  return () => (t += 50);
};

describe("read", () => {
  it("200 valid gives the value with sentAt and receivedAt from the injected clock", async () => {
    const f = fx(async () => json(state));
    const r = await createRoomMusicApi(f, clock()).read("r 1");
    expect(r).toEqual({ ok: true, value: { state, sentAtPerf: 150, receivedAtPerf: 200 } });
    expect(f).toHaveBeenCalledWith("/api/rooms/r%201/music", { method: "GET" });
  });
  it("accepts an unknown source string", async () => {
    const r = await createRoomMusicApi(fx(async () => json({ ...state, source: "radio" }))).read(
      "r1",
    );
    expect(r.ok).toBe(true);
  });
  it("a lounge body needs a queue; a jukebox body does not", async () => {
    const read = (body: unknown) => createRoomMusicApi(fx(async () => json(body))).read("r1");
    expect(await read({ ...state, source: "lounge" })).toEqual({ ok: false, code: "internal" });
    expect((await read({ ...state, source: "lounge", queue: [] })).ok).toBe(true);
    expect((await read(state)).ok).toBe(true);
  });
  it("a bad body is internal, 404 is not_found, an access error keeps its code", async () => {
    expect(await createRoomMusicApi(fx(async () => json({ roomId: 1 }))).read("r1")).toEqual({
      ok: false,
      code: "internal",
    });
    const nf = fx(async () => json({ error: { code: "not_found" } }, 404));
    expect(await createRoomMusicApi(nf).read("r1")).toMatchObject({ ok: false, code: "not_found" });
    const denied = fx(async () => {
      throw new ApiAccessError("forbidden");
    });
    expect(await createRoomMusicApi(denied).read("r1")).toEqual({ ok: false, code: "forbidden" });
  });
});

describe("audio", () => {
  const signal = new AbortController().signal;
  it("GETs the encoded path with the signal and returns the blob", async () => {
    const f = fx(async () => new Response(new Uint8Array([1, 2, 3])));
    const r = await createRoomMusicApi(f).audio("a/b", signal);
    expect(f).toHaveBeenCalledWith("/api/music/tracks/a%2Fb/audio", { signal });
    expect(r.ok && r.value.size).toBe(3);
  });
  it("404 is not_found", async () => {
    const f = fx(async () => json({ error: { code: "not_found" } }, 404));
    expect(await createRoomMusicApi(f).audio("t", signal)).toEqual({
      ok: false,
      code: "not_found",
    });
  });
  it("an aborted request is cancelled", async () => {
    const c = new AbortController();
    const f = fx(async () => {
      c.abort();
      throw new Error("aborted");
    });
    expect(await createRoomMusicApi(f).audio("t", c.signal)).toEqual({
      ok: false,
      code: "cancelled",
    });
  });
});
