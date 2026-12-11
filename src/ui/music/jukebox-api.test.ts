import { describe, expect, it, vi } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { createJukeboxApi } from "./jukebox-api";

const fx = (f: (url: string, init?: RequestInit) => Promise<Response>) =>
  vi.fn(f) as unknown as ApiFetch & ReturnType<typeof vi.fn>;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const state = {
  roomId: "r 1",
  source: "jukebox",
  hasJukebox: true,
  status: "stopped",
  track: null,
  startedAtMs: null,
  pausedOffsetMs: null,
  serverTimeMs: 5,
  playlist: [],
  queue: [],
};
const jh = { "content-type": "application/json" };

describe("createJukeboxApi", () => {
  it("each method hits the right path, method and body", async () => {
    const f = fx(async () => json(state));
    const api = createJukeboxApi(f);
    await api.play("r 1");
    await api.pause("r 1");
    await api.skip("r 1", "t1");
    await api.pick("r 1", null, "t2");
    await api.add("r 1", "t3");
    await api.remove("r 1", "t/4");
    await api.reorder("r 1", ["a", "b"]);
    const b = "/api/rooms/r%201/music";
    expect(f.mock.calls).toEqual([
      [`${b}/play`, { method: "POST" }],
      [`${b}/pause`, { method: "POST" }],
      [`${b}/skip`, { method: "POST", headers: jh, body: JSON.stringify({ trackId: "t1" }) }],
      [
        `${b}/pick`,
        {
          method: "POST",
          headers: jh,
          body: JSON.stringify({ currentTrackId: null, trackId: "t2" }),
        },
      ],
      [`${b}/playlist`, { method: "POST", headers: jh, body: JSON.stringify({ trackId: "t3" }) }],
      [`${b}/playlist/t%2F4`, { method: "DELETE" }],
      [
        `${b}/playlist/order`,
        { method: "PUT", headers: jh, body: JSON.stringify({ trackIds: ["a", "b"] }) },
      ],
    ]);
  });

  it("200 valid state gives the value", async () => {
    const r = await createJukeboxApi(fx(async () => json(state))).play("r");
    expect(r).toEqual({ ok: true, value: state });
  });

  it("a bad body is internal", async () => {
    const r = await createJukeboxApi(fx(async () => json({ nope: 1 }))).play("r");
    expect(r).toEqual({ ok: false, code: "internal" });
  });

  it("passes the error body code through", async () => {
    const f = fx(async () => json({ error: { code: "playlist_full" } }, 409));
    expect(await createJukeboxApi(f).add("r", "t")).toEqual({ ok: false, code: "playlist_full" });
  });

  it("ApiAccessError keeps its code", async () => {
    const f = fx(async () => {
      throw new ApiAccessError("forbidden");
    });
    expect(await createJukeboxApi(f).play("r")).toEqual({ ok: false, code: "forbidden" });
  });
});
