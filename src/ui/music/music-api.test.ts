import { describe, expect, it, vi } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { createMusicApi } from "./music-api";

const fx = (f: (url: string, init: RequestInit) => Promise<Response>) =>
  vi.fn(f) as unknown as ApiFetch & ReturnType<typeof vi.fn>;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const lib = { tracks: [], usedBytes: 0, limitBytes: 1024 ** 3 };
const file = new File([new Uint8Array(4)], "Song.mp3");
const query = new URLSearchParams({ title: "Song", licence: "confirmed" });

describe("load", () => {
  it("GETs the library", async () => {
    const f = fx(async () => json(lib));
    const r = await createMusicApi(f).load();
    expect(r).toEqual({ ok: true, value: lib });
    expect(f).toHaveBeenCalledWith("/api/music/tracks", { method: "GET" });
  });
  it("a bad shape is internal", async () => {
    expect(await createMusicApi(fx(async () => json({ tracks: 1 }))).load()).toEqual({
      ok: false,
      code: "internal",
    });
  });
  it("maps a signed-out error and a throw", async () => {
    const out = createMusicApi(
      fx(async () => {
        throw new ApiAccessError("signed_out");
      }),
    );
    expect(await out.load()).toEqual({ ok: false, code: "unauthenticated" });
    const down = createMusicApi(
      fx(async () => {
        throw new Error("net");
      }),
    );
    expect(await down.load()).toEqual({ ok: false, code: "unavailable" });
  });
});

describe("upload", () => {
  it("POSTs the file with the query, content type and signal; 201 gives the track", async () => {
    const track = { id: "t1" };
    const f = fx(async () => json(track, 201));
    const ac = new AbortController();
    const r = await createMusicApi(f).upload({ file, query }, ac.signal);
    expect(r).toEqual({ ok: true, value: track });
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/music/tracks?title=Song&licence=confirmed");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "content-type": "audio/mpeg" });
    expect(init.body).toBe(file);
    expect(init.signal).toBe(ac.signal);
  });
  it("passes the server's refusal codes through", async () => {
    const u = (res: Response) =>
      createMusicApi(fx(async () => res)).upload({ file, query }, new AbortController().signal);
    expect(await u(json({ error: { code: "audio_too_long" } }, 422))).toEqual({
      ok: false,
      code: "audio_too_long",
    });
    expect(await u(json({ error: { code: "library_full" } }, 409))).toEqual({
      ok: false,
      code: "library_full",
    });
    expect(
      await u(new Response("<html>", { status: 413, headers: { "content-type": "text/html" } })),
    ).toEqual({
      ok: false,
      code: "audio_too_large",
    });
    expect(await u(new Response("oops", { status: 500 }))).toEqual({ ok: false, code: "internal" });
  });
  it("an aborted request is cancelled; an access error keeps its code", async () => {
    const ac = new AbortController();
    const aborting = createMusicApi(
      fx(async () => {
        ac.abort();
        throw new DOMException("aborted", "AbortError");
      }),
    );
    expect(await aborting.upload({ file, query }, ac.signal)).toEqual({
      ok: false,
      code: "cancelled",
    });
    const denied = createMusicApi(
      fx(async () => {
        throw new ApiAccessError("forbidden");
      }),
    );
    expect(await denied.upload({ file, query }, new AbortController().signal)).toEqual({
      ok: false,
      code: "forbidden",
    });
  });
});

describe("remove", () => {
  it("DELETEs the encoded id; 200 {id} and an empty 2xx are ok", async () => {
    const f = fx(async () => json({ id: "a/b" }));
    expect(await createMusicApi(f).remove("a/b")).toEqual({ ok: true, value: { id: "a/b" } });
    expect(f).toHaveBeenCalledWith("/api/music/tracks/a%2Fb", { method: "DELETE" });
    const empty = createMusicApi(fx(async () => new Response(null, { status: 204 })));
    expect(await empty.remove("t1")).toEqual({ ok: true, value: { id: "t1" } });
  });
  it("maps 404, 422 and network failure to codes", async () => {
    for (const [status, code] of [
      [404, "not_found"],
      [422, "not_allowed"],
    ] as const) {
      const api = createMusicApi(fx(async () => json({ error: { code } }, status)));
      expect(await api.remove("t1")).toEqual({ ok: false, code });
    }
    const down = createMusicApi(
      fx(async () => {
        throw new Error("net");
      }),
    );
    expect(await down.remove("t1")).toEqual({ ok: false, code: "unavailable" });
  });
});

describe("rename / setHidden", () => {
  const track = { id: "a/b", title: "New", hidden: false };
  it("rename PATCHes only the given fields as JSON; 200 gives the track", async () => {
    const f = fx(async () => json(track));
    const r = await createMusicApi(f).rename("a/b", { title: "New" });
    expect(r).toEqual({ ok: true, value: track });
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/music/tracks/a%2Fb");
    expect(init.method).toBe("PATCH");
    expect(init.headers).toEqual({ "content-type": "application/json" });
    expect(init.body).toBe('{"title":"New"}');
  });
  it("setHidden PUTs {hidden} to .../hidden", async () => {
    const f = fx(async () => json({ ...track, hidden: true }));
    const api = createMusicApi(f);
    expect((await api.setHidden("t1", true)).ok).toBe(true);
    await api.setHidden("t1", false);
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/music/tracks/t1/hidden");
    expect(init.method).toBe("PUT");
    expect(init.body).toBe('{"hidden":true}');
    expect((f.mock.calls[1] as [string, RequestInit])[1].body).toBe('{"hidden":false}');
  });
  it("passes refusals through and never throws", async () => {
    for (const [status, code] of [
      [404, "not_found"],
      [422, "invalid_option"],
      [503, "unavailable"],
    ] as const) {
      const api = createMusicApi(fx(async () => json({ error: { code } }, status)));
      expect(await api.rename("t1", { title: "x" })).toEqual({ ok: false, code });
      expect(await api.setHidden("t1", true)).toEqual({ ok: false, code });
    }
    const forbidden = createMusicApi(
      fx(async () => {
        throw new ApiAccessError("forbidden");
      }),
    );
    expect(await forbidden.setHidden("t1", true)).toEqual({ ok: false, code: "forbidden" });
    const out = createMusicApi(
      fx(async () => {
        throw new ApiAccessError("signed_out");
      }),
    );
    expect(await out.rename("t1", { title: "x" })).toEqual({ ok: false, code: "unauthenticated" });
    const down = createMusicApi(
      fx(async () => {
        throw new Error("net");
      }),
    );
    expect(await down.rename("t1", { title: "x" })).toEqual({ ok: false, code: "unavailable" });
    const bad = createMusicApi(fx(async () => json({ nope: 1 })));
    expect(await bad.setHidden("t1", true)).toEqual({ ok: false, code: "internal" });
  });
});
