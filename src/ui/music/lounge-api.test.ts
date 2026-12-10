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

  describe("upload", () => {
    const file = (name = "Bài ca.mp3") => new File([new Uint8Array([1, 2, 3])], name);
    const track = { id: "t1", title: "Bài ca" };
    const q = () => new URLSearchParams({ title: "Bài ca", licence: "confirmed" });

    it("upload POSTs the file as audio/mpeg with the query to the encoded room path", async () => {
      const f = fx(async () => json({ track, state }, 201));
      const body = file();
      const ac = new AbortController();
      await createLoungeApi(f).upload("r 1", { file: body, query: q() }, ac.signal);
      expect(f.mock.calls).toEqual([
        [
          `/api/rooms/r%201/music/queue/upload?${q().toString()}`,
          {
            method: "POST",
            headers: { "content-type": "audio/mpeg" },
            body,
            signal: ac.signal,
          },
        ],
      ]);
    });

    it("upload of a non-.mp3 name is audio_invalid without a request", async () => {
      const f = fx(async () => json({ track, state }, 201));
      const api = createLoungeApi(f);
      const sig = new AbortController().signal;
      for (const name of ["a.m4a", "a.mp4", "noext"]) {
        expect(await api.upload("r", { file: file(name), query: q() }, sig)).toEqual({
          ok: false,
          code: "audio_invalid",
        });
      }
      expect(f).not.toHaveBeenCalled();
    });

    it("201 with a valid track and state gives the value; a null state is accepted; a bad body is internal", async () => {
      const sig = new AbortController().signal;
      const run = (body: unknown) =>
        createLoungeApi(fx(async () => json(body, 201))).upload(
          "r",
          { file: file(), query: q() },
          sig,
        );
      expect(await run({ track, state })).toEqual({ ok: true, value: { track, state } });
      expect(await run({ track, state: null })).toEqual({
        ok: true,
        value: { track, state: null },
      });
      expect(await run({ track: { id: 1 }, state })).toEqual({ ok: false, code: "internal" });
      expect(await run({ track, state: { nope: 1 } })).toEqual({ ok: false, code: "internal" });
    });

    it("an aborted upload is cancelled; an error body passes its code; an unreadable 413 is audio_too_large", async () => {
      const ac = new AbortController();
      const aborting = fx(async () => {
        ac.abort();
        throw new DOMException("x", "AbortError");
      });
      expect(
        await createLoungeApi(aborting).upload("r", { file: file(), query: q() }, ac.signal),
      ).toEqual({
        ok: false,
        code: "cancelled",
      });
      const sig = new AbortController().signal;
      const coded = fx(async () => json({ error: { code: "member_quota" } }, 409));
      expect(await createLoungeApi(coded).upload("r", { file: file(), query: q() }, sig)).toEqual({
        ok: false,
        code: "member_quota",
      });
      const big = fx(async () => new Response("<html>", { status: 413 }));
      expect(await createLoungeApi(big).upload("r", { file: file(), query: q() }, sig)).toEqual({
        ok: false,
        code: "audio_too_large",
      });
    });
  });
});
