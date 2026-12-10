import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.hoisted(() => vi.fn(() => ({})));
const getDrive = vi.hoisted(() => vi.fn(() => ({})));
const svc = vi.hoisted(() => ({
  listTracks: vi.fn(),
  uploadTrack: vi.fn(),
  renameTrack: vi.fn(),
  setTrackHidden: vi.fn(),
  deleteTrack: vi.fn(),
  getTrackAudio: vi.fn(),
}));
vi.mock("@/server/music/library", () => svc);
vi.mock("@/server/db/pool", () => ({ getPool }));
vi.mock("@/server/drive/drive", () => ({ getDrive }));

import { GET, POST } from "./tracks/route";
import { DELETE, PATCH } from "./tracks/[id]/route";
import { PUT } from "./tracks/[id]/hidden/route";
import { GET as AUDIO } from "./tracks/[id]/audio/route";

const ISSUER = "https://api.mmlabs.online";
const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const noParams = { params: Promise.resolve({}) };
const idParams = (id: string) => ({ params: Promise.resolve({ id }) });

const fakeAuth = (orgRoles: string[]) => {
  vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
  globalThis.__simapAuth = {
    issuer: ISSUER,
    deps: {
      verifier: {
        verify: async () => ({
          ok: true,
          identity: {
            sub: "22222222-2222-4222-8222-222222222222",
            email: "a@example.com",
            org: "o1",
            orgRoles,
          },
        }),
      },
      memberGate: async () => "active",
      log: () => {},
    },
  };
};

// ---- fixtures
const cat = (...p: Uint8Array[]) => {
  const out = new Uint8Array(p.reduce((n, x) => n + x.length, 0));
  let at = 0;
  for (const x of p) {
    out.set(x, at);
    at += x.length;
  }
  return out;
};
const u32 = (n: number) => Uint8Array.of(n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
const str = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const box = (t: string, ...p: Uint8Array[]) => {
  const b = cat(...p);
  return cat(u32(8 + b.length), str(t), b);
};
const mp3Frame = () => {
  const f = new Uint8Array(417);
  f.set([0xff, 0xfb, 0x90, 0x00]);
  return f;
};
const mp3 = (n = 10) => cat(...Array.from({ length: n }, mp3Frame));
const m4a = (durationMs: number) => {
  const dc = cat(Uint8Array.of(0x04, 13, 0x40, 0x15), new Uint8Array(11));
  const esds = box("esds", new Uint8Array(4), Uint8Array.of(0x03, 3 + dc.length, 0, 1, 0), dc);
  const trak = box(
    "trak",
    box(
      "mdia",
      box("hdlr", new Uint8Array(8), str("soun"), new Uint8Array(12)),
      box(
        "minf",
        box("stbl", box("stsd", new Uint8Array(4), u32(1), box("mp4a", new Uint8Array(28), esds))),
      ),
    ),
  );
  const mvhd = box("mvhd", new Uint8Array(12), u32(1000), u32(durationMs), new Uint8Array(80));
  return cat(box("ftyp", str("M4A "), new Uint8Array(4)), box("moov", mvhd, trak));
};

const QS = "title=Song&artist=Band&licence=confirmed";
const upload = (
  body: BodyInit | null,
  o: { qs?: string; type?: string; headers?: Record<string, string> } = {},
) =>
  new Request(`http://x/api/music/tracks?${o.qs ?? QS}`, {
    method: "POST",
    body,
    headers: {
      "content-type": o.type ?? "audio/mpeg",
      authorization: "Bearer t",
      ...o.headers,
    },
    ...(body instanceof ReadableStream ? { duplex: "half" } : {}),
  } as RequestInit);
const json = (method: string, body: unknown, path = `tracks/${ID}`) =>
  new Request(`http://x/api/music/${path}`, {
    method,
    body: JSON.stringify(body),
    headers: { "content-type": "application/json", authorization: "Bearer t" },
  });
const get = () =>
  new Request("http://x/api/music/tracks", { headers: { authorization: "Bearer t" } });

const dto = {
  id: ID,
  title: "Song",
  artist: "Band",
  format: "mp3",
  durationMs: 261,
  sizeBytes: 4170,
  uploadedBy: "22222222-2222-4222-8222-222222222222",
  uploadedAt: "2026-12-08T00:00:00.000Z",
  hidden: false,
  source: "admin",
};

beforeEach(() => {
  for (const f of [...Object.values(svc), getPool, getDrive]) f.mockReset();
  getPool.mockReturnValue({});
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

const notCalled = () => {
  expect(getPool).not.toHaveBeenCalled();
  for (const f of Object.values(svc)) expect(f).not.toHaveBeenCalled();
};

describe("music routes", () => {
  it("Manager and User get 422 not_allowed on POST, PATCH and PUT hidden before the body, getPool or the service", async () => {
    for (const role of ["simap:manager", "simap:user"]) {
      fakeAuth([role]);
      const cancel = vi.fn();
      const stream = new ReadableStream({ cancel });
      const rs = [
        await POST(upload(stream), noParams),
        await PATCH(json("PATCH", { title: "x" }), idParams(ID)),
        await PUT(json("PUT", { hidden: true }, `tracks/${ID}/hidden`), idParams(ID)),
      ];
      for (const r of rs)
        expect([r.status, await r.json()]).toEqual([422, { error: { code: "not_allowed" } }]);
      expect(cancel).not.toHaveBeenCalled();
    }
    notCalled();
  });

  it("POST Admin happy path: 201 with the DTO, scope and sub passed, no driveFileId or etag in the response", async () => {
    fakeAuth(["simap:admin"]);
    svc.uploadTrack.mockResolvedValue({ ok: true, value: dto });
    const r = await POST(upload(mp3()), noParams);
    expect(r.status).toBe(201);
    expect(r.headers.get("Cache-Control")).toBe("no-store");
    const text = await r.text();
    expect(JSON.parse(text)).toEqual(dto);
    expect(text).not.toMatch(/driveFileId|etag|licence/i);
    const [, , scope, sub, t] = svc.uploadTrack.mock.calls[0];
    expect(scope.orgId).toBe("o1");
    expect(sub).toBe("22222222-2222-4222-8222-222222222222");
    expect(t).toMatchObject({ format: "mp3", title: "Song", artist: "Band" });
    expect(t.durationMs).toBe(261);
    expect(t.bytes.byteLength).toBe(4170);
  });

  it("POST accepts a body of exactly 15 MB", async () => {
    fakeAuth(["simap:admin"]);
    svc.uploadTrack.mockResolvedValue({ ok: true, value: dto });
    const body = new Uint8Array(15 * 1024 * 1024);
    body.set(mp3());
    const r = await POST(upload(body), noParams);
    expect(r.status).toBe(201);
    expect(svc.uploadTrack.mock.calls[0][4].bytes.byteLength).toBe(15 * 1024 * 1024);
  });

  it("POST refusals return 422 before getPool and uploadTrack are called", async () => {
    fakeAuth(["simap:admin"]);
    const big = new Uint8Array(15 * 1024 * 1024 + 1);
    const streamed = new ReadableStream<Uint8Array>({
      pull(c) {
        c.enqueue(new Uint8Array(1024 * 1024));
      },
    });
    const cases: [string, Request, number, string][] = [
      ["bad header", upload(new Uint8Array(500).fill(1)), 422, "audio_invalid"],
      ["wrong content type", upload(mp3(), { type: "text/plain" }), 422, "audio_invalid"],
      ["empty body", upload(null), 422, "audio_invalid"],
      ["declared length over the cap", upload(big), 422, "audio_too_large"],
      ["streamed body over the cap", upload(streamed), 422, "audio_too_large"],
      ["too long", upload(m4a(600_001), { type: "audio/mp4" }), 422, "audio_too_long"],
      ["zero duration", upload(m4a(0), { type: "audio/mp4" }), 422, "audio_invalid"],
      ["licence missing", upload(mp3(), { qs: "title=Song" }), 422, "licence_not_confirmed"],
      [
        "licence=yes",
        upload(mp3(), { qs: "title=Song&licence=yes" }),
        422,
        "licence_not_confirmed",
      ],
      ["bad title", upload(mp3(), { qs: "title=&licence=confirmed" }), 422, "invalid_option"],
      ["unknown key", upload(mp3(), { qs: `${QS}&x=1` }), 400, "invalid_request"],
    ];
    for (const [name, req, status, code] of cases) {
      const r = await POST(req, noParams);
      expect([name, r.status, await r.json()]).toEqual([name, status, { error: { code } }]);
    }
    notCalled();
  });

  it("POST accepts a ten-minute MP4 and passes service refusals through", async () => {
    fakeAuth(["simap:admin"]);
    svc.uploadTrack.mockResolvedValue({ ok: false, status: 409, code: "library_full" });
    const r = await POST(upload(m4a(600_000), { type: "video/mp4" }), noParams);
    expect([r.status, await r.json()]).toEqual([409, { error: { code: "library_full" } }]);
    expect(svc.uploadTrack.mock.calls[0][4]).toMatchObject({ format: "mp4", durationMs: 600_000 });
  });

  it("GET list passes {includeHidden, sub} and returns {tracks, usedBytes, limitBytes}", async () => {
    const out = { tracks: [dto], usedBytes: 4170, limitBytes: 1024 ** 3 };
    svc.listTracks.mockResolvedValue(out);
    fakeAuth(["simap:user"]);
    let r = await GET(get(), noParams);
    expect([r.status, await r.json()]).toEqual([200, out]);
    expect(r.headers.get("Cache-Control")).toBe("no-store");
    expect(svc.listTracks.mock.calls[0][2]).toEqual({
      includeHidden: false,
      sub: "22222222-2222-4222-8222-222222222222",
    });
    fakeAuth(["simap:admin"]);
    r = await GET(get(), noParams);
    expect(r.status).toBe(200);
    expect(svc.listTracks.mock.calls[1][2]).toEqual({
      includeHidden: true,
      sub: "22222222-2222-4222-8222-222222222222",
    });
  });

  it("list, upload, rename and hide responses never contain driveFileId or etag", async () => {
    fakeAuth(["simap:admin"]);
    svc.listTracks.mockResolvedValue({ tracks: [dto], usedBytes: 1, limitBytes: 2 });
    svc.renameTrack.mockResolvedValue({ ok: true, value: dto });
    svc.setTrackHidden.mockResolvedValue({ ok: true, value: dto });
    const rs = [
      await GET(get(), noParams),
      await PATCH(json("PATCH", { title: "x" }), idParams(ID)),
      await PUT(json("PUT", { hidden: true }, `tracks/${ID}/hidden`), idParams(ID)),
    ];
    for (const r of rs) expect(await r.text()).not.toMatch(/driveFileId|etag|licence/i);
  });

  it("PATCH and PUT: non-UUID id is 404 before the Admin check; validator codes; repeat PUT is 200", async () => {
    fakeAuth(["simap:user"]);
    let r = await PATCH(json("PATCH", { title: "x" }, "tracks/zzz"), idParams("zzz"));
    expect([r.status, await r.json()]).toEqual([404, { error: { code: "not_found" } }]);
    r = await PUT(json("PUT", { hidden: true }, "tracks/zzz/hidden"), idParams("zzz"));
    expect(r.status).toBe(404);

    fakeAuth(["simap:admin"]);
    const bad: [Response, number, string][] = [
      [await PATCH(json("PATCH", {}), idParams(ID)), 400, "invalid_request"],
      [await PATCH(json("PATCH", { title: "" }), idParams(ID)), 422, "invalid_option"],
      [await PUT(json("PUT", { hidden: "yes" }), idParams(ID)), 400, "invalid_request"],
      [
        await PATCH(
          new Request("http://x", {
            method: "PATCH",
            body: "{",
            headers: { "content-type": "application/json", authorization: "Bearer t" },
          }),
          idParams(ID),
        ),
        400,
        "invalid_request",
      ],
    ];
    for (const [res, status, code] of bad)
      expect([res.status, await res.json()]).toEqual([status, { error: { code } }]);
    expect(svc.renameTrack).not.toHaveBeenCalled();
    expect(svc.setTrackHidden).not.toHaveBeenCalled();

    svc.setTrackHidden.mockResolvedValue({ ok: true, value: { ...dto, hidden: true } });
    for (let i = 0; i < 2; i++) {
      r = await PUT(json("PUT", { hidden: true }, `tracks/${ID}/hidden`), idParams(ID));
      expect(r.status).toBe(200);
    }
    svc.renameTrack.mockResolvedValue({ ok: false, status: 404, code: "not_found" });
    r = await PATCH(json("PATCH", { title: "x" }), idParams(ID));
    expect(r.status).toBe(404);
  });

  it("getPool null gives 503 unavailable", async () => {
    fakeAuth(["simap:admin"]);
    getPool.mockReturnValue(null as never);
    for (const r of [
      await GET(get(), noParams),
      await POST(upload(mp3()), noParams),
      await PATCH(json("PATCH", { title: "x" }), idParams(ID)),
      await PUT(json("PUT", { hidden: true }, `tracks/${ID}/hidden`), idParams(ID)),
    ]) {
      expect([r.status, await r.json()]).toEqual([503, { error: { code: "unavailable" } }]);
    }
  });

  describe("audio GET", () => {
    const ETAG = `"${"b".repeat(64)}"`;
    const audioReq = (headers: Record<string, string> = {}, signal?: AbortSignal) =>
      new Request(`http://x/api/music/tracks/${ID}/audio`, {
        headers: { authorization: "Bearer t", ...headers },
        signal,
      });
    const stream = (format: "mp3" | "mp4", bytes: Uint8Array) => ({
      ok: true,
      value: {
        kind: "stream",
        body: new ReadableStream<Uint8Array>({
          start(c) {
            c.enqueue(bytes);
            c.close();
          },
        }),
        etag: ETAG,
        format,
        sizeBytes: bytes.length,
      },
    });

    it("non-UUID id → 404 before getPool and the service", async () => {
      fakeAuth(["simap:user"]);
      const r = await AUDIO(audioReq(), idParams("zzz"));
      expect([r.status, await r.json()]).toEqual([404, { error: { code: "not_found" } }]);
      notCalled();
    });

    it("getPool null → 503 unavailable", async () => {
      fakeAuth(["simap:user"]);
      getPool.mockReturnValue(null as never);
      const r = await AUDIO(audioReq(), idParams(ID));
      expect([r.status, await r.json()]).toEqual([503, { error: { code: "unavailable" } }]);
      expect(svc.getTrackAudio).not.toHaveBeenCalled();
    });

    it("passes scope, id, isAdmin (admin only), If-None-Match and req.signal", async () => {
      svc.getTrackAudio.mockResolvedValue({
        ok: true,
        value: { kind: "not_modified", etag: ETAG },
      });
      for (const [role, admin] of [
        ["simap:admin", true],
        ["simap:manager", false],
        ["simap:user", false],
      ] as const) {
        fakeAuth([role]);
        svc.getTrackAudio.mockClear();
        const ctl = new AbortController();
        await AUDIO(audioReq({ "if-none-match": ETAG }, ctl.signal), idParams(ID));
        const [, , scope, id, o] = svc.getTrackAudio.mock.calls[0];
        expect(scope.orgId).toBe("o1");
        expect(id).toBe(ID);
        expect(o.isAdmin).toBe(admin);
        expect(o.ifNoneMatch).toBe(ETAG);
        expect(o.signal).toBeInstanceOf(AbortSignal);
      }
    });

    it("200: streamed bytes, Content-Type from the format, and the full header set", async () => {
      fakeAuth(["simap:user"]);
      for (const [format, type] of [
        ["mp3", "audio/mpeg"],
        ["mp4", "audio/mp4"],
      ] as const) {
        svc.getTrackAudio.mockResolvedValue(stream(format, Uint8Array.of(1, 2, 3, 4, 5)));
        const r = await AUDIO(audioReq(), idParams(ID));
        expect(r.status).toBe(200);
        expect(Array.from(new Uint8Array(await r.arrayBuffer()))).toEqual([1, 2, 3, 4, 5]);
        const h = (n: string) => r.headers.get(n);
        expect(h("Content-Type")).toBe(type);
        expect(h("Content-Length")).toBe("5");
        expect(h("ETag")).toBe(ETAG);
        expect(h("Cache-Control")).toBe("private, no-cache");
        expect(h("Vary")).toBe("Authorization");
        expect(h("X-Content-Type-Options")).toBe("nosniff");
        expect(h("Content-Disposition")).toBe("inline");
        expect(h("Content-Security-Policy")).toBe("sandbox");
        expect(h("Accept-Ranges")).toBe("none");
      }
    });

    it("304 carries ETag, Cache-Control, Vary, nosniff and no body", async () => {
      fakeAuth(["simap:user"]);
      svc.getTrackAudio.mockResolvedValue({
        ok: true,
        value: { kind: "not_modified", etag: ETAG },
      });
      const r = await AUDIO(audioReq({ "if-none-match": ETAG }), idParams(ID));
      expect(r.status).toBe(304);
      expect(r.headers.get("ETag")).toBe(ETAG);
      expect(r.headers.get("Cache-Control")).toBe("private, no-cache");
      expect(r.headers.get("Vary")).toBe("Authorization");
      expect(r.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(await r.text()).toBe("");
    });

    it("service refusals pass through as JSON errors", async () => {
      fakeAuth(["simap:user"]);
      for (const [status, code] of [
        [404, "not_found"],
        [502, "drive_error"],
        [503, "unavailable"],
      ] as const) {
        svc.getTrackAudio.mockResolvedValue({ ok: false, status, code });
        const r = await AUDIO(audioReq(), idParams(ID));
        expect([r.status, await r.json()]).toEqual([status, { error: { code } }]);
      }
    });
  });
  describe("DELETE track", () => {
    const SUB = "22222222-2222-4222-8222-222222222222";
    const del = (id = ID, auth = true) =>
      DELETE(
        new Request(`http://x/api/music/tracks/${id}`, {
          method: "DELETE",
          headers: auth ? { authorization: "Bearer t" } : {},
        }),
        idParams(id),
      );

    it("non-canonical id is 404 with no service call", async () => {
      fakeAuth(["simap:admin"]);
      const r = await del("nope");
      expect([r.status, await r.json()]).toEqual([404, { error: { code: "not_found" } }]);
      expect(svc.deleteTrack).not.toHaveBeenCalled();
    });

    it("Admin token calls deleteTrack(pool, getDrive, scope, { sub, isAdmin: true }, id) and returns 200 { id } with no-store", async () => {
      fakeAuth(["simap:admin"]);
      svc.deleteTrack.mockResolvedValue({ ok: true, value: { id: ID } });
      const r = await del();
      expect([r.status, await r.json()]).toEqual([200, { id: ID }]);
      expect(r.headers.get("Cache-Control")).toBe("no-store");
      const [pool, drive, scope, actor, id] = svc.deleteTrack.mock.calls[0];
      expect(pool).toBe(getPool.mock.results[0].value);
      expect(drive).toBe(getDrive);
      expect(scope.orgId).toBe("o1");
      expect(actor).toEqual({ sub: SUB, isAdmin: true });
      expect(id).toBe(ID);
    });

    it("User token passes isAdmin false; the service's 422 not_allowed and 404 not_found are passed through", async () => {
      fakeAuth(["simap:user"]);
      for (const [status, code] of [
        [422, "not_allowed"],
        [404, "not_found"],
      ] as const) {
        svc.deleteTrack.mockResolvedValueOnce({ ok: false, status, code });
        const r = await del();
        expect([r.status, await r.json()]).toEqual([status, { error: { code } }]);
        expect(svc.deleteTrack.mock.calls.at(-1)?.[3]).toEqual({ sub: SUB, isAdmin: false });
      }
    });

    it("no pool is 503 with no service call", async () => {
      fakeAuth(["simap:admin"]);
      getPool.mockReturnValue(null as never);
      const r = await del();
      expect([r.status, await r.json()]).toEqual([503, { error: { code: "unavailable" } }]);
      expect(svc.deleteTrack).not.toHaveBeenCalled();
    });

    it("missing token is 401 from the wrapper and the service is never called", async () => {
      fakeAuth(["simap:admin"]);
      globalThis.__simapAuth!.deps.verifier = { verify: async () => ({ ok: false }) } as never;
      const r = await del(ID, false);
      expect(r.status).toBe(401);
      expect(svc.deleteTrack).not.toHaveBeenCalled();
    });
  });
});
