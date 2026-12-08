import { describe, expect, it, vi } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { createLoungeApi } from "./lounge-api";

const fx = (f: (url: string, init?: RequestInit) => Promise<Response>) =>
  vi.fn(f) as unknown as ApiFetch & ReturnType<typeof vi.fn>;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const state = {
  roomId: "r 1",
  source: "lounge",
  hasJukebox: false,
  status: "stopped",
  track: null,
  startedAtMs: null,
  pausedOffsetMs: null,
  serverTimeMs: 5,
  playlist: [],
  queue: [],
};

describe("createLoungeApi", () => {
  it("add POSTs the track id as JSON to the encoded room path", async () => {
    const f = fx(async () => json(state));
    await createLoungeApi(f).add("r 1", "t1");
    expect(f.mock.calls).toEqual([
      [
        "/api/rooms/r%201/music/queue",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ trackId: "t1" }),
        },
      ],
    ]);
  });

  it("remove DELETEs the encoded item path", async () => {
    const f = fx(async () => json(state));
    await createLoungeApi(f).remove("r 1", "i/2");
    expect(f.mock.calls).toEqual([["/api/rooms/r%201/music/queue/i%2F2", { method: "DELETE" }]]);
  });

  it("200 valid state gives the value", async () => {
    const r = await createLoungeApi(fx(async () => json(state))).add("r", "t");
    expect(r).toEqual({ ok: true, value: state });
  });

  it("a bad body is internal", async () => {
    const r = await createLoungeApi(fx(async () => json({ nope: 1 }))).remove("r", "i");
    expect(r).toEqual({ ok: false, code: "internal" });
  });

  it("passes the error body code through", async () => {
    const f = fx(async () => json({ error: { code: "queue_full" } }, 409));
    expect(await createLoungeApi(f).add("r", "t")).toEqual({ ok: false, code: "queue_full" });
  });

  it("ApiAccessError keeps its code", async () => {
    const f = fx(async () => {
      throw new ApiAccessError("forbidden");
    });
    expect(await createLoungeApi(f).add("r", "t")).toEqual({ ok: false, code: "forbidden" });
  });
});
