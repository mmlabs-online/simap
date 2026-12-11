import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.fn<() => unknown>(() => ({}));
const reserveLoungeUpload = vi.fn();
const uploadToLounge = vi.fn();
const replayLoungeUpload = vi.fn();
const readMusic = vi.fn();
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/drive/drive", () => ({ getDrive: () => ({}) }));
vi.mock("@/server/music/lounge", () => ({
  reserveLoungeUpload: (...a: unknown[]) => reserveLoungeUpload(...a),
}));
vi.mock("@/server/music/lounge-upload", () => ({
  uploadToLounge: (...a: unknown[]) => uploadToLounge(...a),
  replayLoungeUpload: (...a: unknown[]) => replayLoungeUpload(...a),
}));
vi.mock("@/server/music/playback", () => ({ readMusic: (...a: unknown[]) => readMusic(...a) }));

const { POST } = await import("./route");

const ISSUER = "https://api.mmlabs.online";
const ID = "5b0c9a4e-1f3d-4c6a-9d2e-7a8b1c2d3e4f";
const RID = "8b0c9a4e-1f3d-4c6a-9d2e-7a8b1c2d3e4f";
const SA_KEY = "simap:super-admin";

const fakeAuth = (orgRoles: string[], superAdmin = false) => {
  vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
  globalThis.__simapAuth = {
    issuer: ISSUER,
    deps: {
      verifier: {
        verify: async () => ({
          ok: true,
          identity: {
            sub: "s1",
            email: "a@example.com",
            org: "o1",
            orgRoles,
            ...(superAdmin && { appRoles: [SA_KEY], orgAccess: "super_admin", lifetimeS: 3600 }),
          },
        }),
      },
      memberGate: async () => "active",
      log: () => {},
      superAdminRole: SA_KEY,
      accessAudit: async () => {},
    },
  } as never;
};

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
  o: { id?: string; qs?: string; type?: string; auth?: boolean } = {},
) => {
  const id = o.id ?? ID;
  return POST(
    new Request(`http://x/api/rooms/${id}/music/queue/upload?${o.qs ?? QS}`, {
      method: "POST",
      body,
      // @ts-expect-error node fetch needs duplex for stream bodies
      duplex: "half",
      headers: {
        "content-type": o.type ?? "audio/mpeg",
        ...(o.auth === false ? {} : { authorization: "Bearer t" }),
      },
    }),
    { params: Promise.resolve({ id }) },
  );
};

const release = vi.fn();
const member = { id: "m1", displayName: "An" };
const track = { id: "t1", title: "Song", source: "lounge", uploadedByName: "An" };
const state = { roomId: ID, source: "lounge", queue: [] };
const reserved = () => ({ ok: true, value: { id: "r1", member, release } });
const refuse = (status: number, code: string) => ({ ok: false, status, code });

beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  for (const f of [reserveLoungeUpload, uploadToLounge, replayLoungeUpload, readMusic, release])
    f.mockReset();
  reserveLoungeUpload.mockImplementation(async () => reserved());
  uploadToLounge.mockResolvedValue({ ok: true, value: { track, state } });
  replayLoungeUpload.mockResolvedValue(null);
  fakeAuth(["simap:user"]);
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

const json = async (r: Response) => [r.status, await r.json()];
const err = (status: number, code: string) => [status, { error: { code } }];

describe("POST /api/rooms/[id]/music/queue/upload", () => {
  it("no auth is 401 from the wrapper and nothing is called", async () => {
    globalThis.__simapAuth!.deps.verifier = { verify: async () => ({ ok: false }) } as never;
    const r = await upload(mp3(), { auth: false });
    expect(r.status).toBe(401);
    expect(reserveLoungeUpload).not.toHaveBeenCalled();
    expect(uploadToLounge).not.toHaveBeenCalled();
  });

  it("non-UUID room is 404 and a bad query is 400; neither reserves", async () => {
    expect(await json(await upload(mp3(), { id: "zzz" }))).toEqual(err(404, "not_found"));
    expect(await json(await upload(mp3(), { qs: `${QS}&x=1` }))).toEqual(
      err(400, "invalid_request"),
    );
    expect(await json(await upload(mp3(), { qs: "licence=confirmed" }))).toEqual(
      err(400, "invalid_request"),
    );
    expect(reserveLoungeUpload).not.toHaveBeenCalled();
  });

  it("201 returns { track, state } with no-store, scope and sub passed, reservation released", async () => {
    const r = await upload(mp3());
    expect(r.status).toBe(201);
    expect(r.headers.get("Cache-Control")).toBe("no-store");
    expect(await r.json()).toEqual({ track, state });
    const [, , scope, sub, roomId, res, t] = uploadToLounge.mock.calls[0]!;
    expect(scope.orgId).toBe("o1");
    expect([sub, roomId]).toEqual(["s1", ID]);
    expect(res.member).toEqual(member);
    expect(t).toMatchObject({ title: "Song", artist: "Band", durationMs: 261 });
    expect(t.bytes.byteLength).toBe(4170);
    expect(release).toHaveBeenCalledTimes(1);
    expect(readMusic).not.toHaveBeenCalled();
  });

  it("a null state answers with the room's current readMusic state", async () => {
    uploadToLounge.mockResolvedValue({ ok: true, value: { track, state: null } });
    readMusic.mockResolvedValue({ ok: true, value: { roomId: ID, source: "jukebox" } });
    const r = await upload(mp3());
    expect(await json(r)).toEqual([201, { track, state: { roomId: ID, source: "jukebox" } }]);
  });

  it("refusals: each code, status, reservation released, and no upload before the Drive step", async () => {
    const big = new Uint8Array(15 * 1024 * 1024 + 1);
    const streamed = new ReadableStream<Uint8Array>({
      pull(c) {
        c.enqueue(new Uint8Array(1024 * 1024));
      },
    });
    const cases: [string, () => Promise<Response>, number, string][] = [
      ["licence", () => upload(mp3(), { qs: "title=Song" }), 422, "licence_not_confirmed"],
      ["bad title", () => upload(mp3(), { qs: "title=&licence=confirmed" }), 422, "invalid_option"],
      [
        "mp4 bytes",
        () => upload(m4a(1000), { type: "application/octet-stream" }),
        422,
        "audio_invalid",
      ],
      ["mp4 type", () => upload(m4a(1000), { type: "video/mp4" }), 422, "audio_invalid"],
      ["garbage", () => upload(new Uint8Array(500).fill(1)), 422, "audio_invalid"],
      ["empty", () => upload(null), 422, "audio_invalid"],
      ["declared too large", () => upload(big), 422, "audio_too_large"],
      ["streamed too large", () => upload(streamed), 422, "audio_too_large"],
    ];
    for (const [name, call, status, code] of cases) {
      release.mockClear();
      const r = await call();
      expect([name, ...(await json(r))]).toEqual([name, ...err(status, code)]);
      expect([name, release.mock.calls.length]).toEqual([name, 1]);
    }
    expect(uploadToLounge).not.toHaveBeenCalled();
    for (const [status, code] of [
      [409, "library_full"],
      [409, "member_quota"],
      [502, "drive_error"],
      [503, "unavailable"],
    ] as const) {
      release.mockClear();
      uploadToLounge.mockResolvedValueOnce(refuse(status, code));
      expect(await json(await upload(mp3()))).toEqual(err(status, code));
      expect(release).toHaveBeenCalledTimes(1);
    }
  });

  it("passes { requestId, expectedPrice } to the service; both null when absent", async () => {
    await upload(mp3());
    expect(uploadToLounge.mock.calls.at(-1)![7]).toEqual({ requestId: null, expectedPrice: null });
    expect(replayLoungeUpload).not.toHaveBeenCalled();
    await upload(mp3(), { qs: `${QS}&requestId=${RID}&expectedPrice=2` });
    expect(uploadToLounge.mock.calls.at(-1)![7]).toEqual({ requestId: RID, expectedPrice: 2 });
    expect(replayLoungeUpload.mock.calls[0]!.slice(2)).toEqual(["s1", RID]);
  });

  it("a requestId replay answers 200 { track, state } before the reservation; the body is never read", async () => {
    replayLoungeUpload.mockResolvedValue({ track, deleted: false });
    readMusic.mockResolvedValue({ ok: true, value: state });
    const body = new ReadableStream<Uint8Array>({
      pull() {
        throw new Error("body read");
      },
    });
    const r = await upload(body, { qs: `${QS}&requestId=${RID}` });
    expect(await json(r)).toEqual([200, { track, state }]);
    expect(reserveLoungeUpload).not.toHaveBeenCalled();
    expect(uploadToLounge).not.toHaveBeenCalled();
  });

  it("an in-transaction replay answers the same 200 with the room's current state", async () => {
    uploadToLounge.mockResolvedValue({ ok: true, value: { track, state: null, replay: true } });
    readMusic.mockResolvedValue({ ok: true, value: state });
    expect(await json(await upload(mp3(), { qs: `${QS}&requestId=${RID}` }))).toEqual([
      200,
      { track, state },
    ]);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("a replay of a deleted upload is 404 with no reservation", async () => {
    replayLoungeUpload.mockResolvedValue({ track, deleted: true });
    expect(await json(await upload(mp3(), { qs: `${QS}&requestId=${RID}` }))).toEqual(
      err(404, "not_found"),
    );
    expect(reserveLoungeUpload).not.toHaveBeenCalled();
  });

  it("bad requestId or expectedPrice is 400 before the reservation", async () => {
    for (const x of ["requestId=nope", "expectedPrice=2001", "expectedPrice=01"]) {
      expect(await json(await upload(mp3(), { qs: `${QS}&${x}` }))).toEqual(
        err(400, "invalid_request"),
      );
    }
    expect(reserveLoungeUpload).not.toHaveBeenCalled();
    expect(replayLoungeUpload).not.toHaveBeenCalled();
  });

  it("price_changed and not_enough_points pass through; the reservation is released", async () => {
    for (const [status, code] of [
      [409, "price_changed"],
      [422, "not_enough_points"],
    ] as const) {
      release.mockClear();
      uploadToLounge.mockResolvedValueOnce(refuse(status, code));
      expect(await json(await upload(mp3()))).toEqual(err(status, code));
      expect(release).toHaveBeenCalledTimes(1);
    }
  });

  it("audio_too_long comes from the duration check", async () => {
    // A 10 min 1 s MP3 at 128 kbps.
    const frames = Math.ceil(601 / 0.026122);
    const r = await upload(mp3(frames));
    expect(await json(r)).toEqual(err(422, "audio_too_long"));
    expect(uploadToLounge).not.toHaveBeenCalled();
  });

  it("preflight refusals come from the service; the body is never read and nothing uploads", async () => {
    const codes = [
      [409, "not_checked_in"],
      [422, "not_checked_in_here"],
      [422, "not_allowed"],
      [409, "not_a_lounge"],
      [409, "queue_limit"],
      [409, "queue_full"],
      [404, "not_found"],
    ] as const;
    for (const [status, code] of codes) {
      reserveLoungeUpload.mockResolvedValueOnce(refuse(status, code));
      const body = new ReadableStream<Uint8Array>({
        pull() {
          throw new Error("body read");
        },
      });
      expect(await json(await upload(body, { qs: "title=" }))).toEqual(err(status, code));
    }
    expect(uploadToLounge).not.toHaveBeenCalled();
  });

  it("order: a refused member wins over a missing licence; a missing licence wins over a bad title and an oversized body", async () => {
    reserveLoungeUpload.mockResolvedValueOnce(refuse(409, "not_checked_in"));
    expect(await json(await upload(mp3(), { qs: "title=x" }))).toEqual(err(409, "not_checked_in"));
    expect(
      await json(await upload(new Uint8Array(15 * 1024 * 1024 + 1), { qs: "title=%20" })),
    ).toEqual(err(422, "licence_not_confirmed"));
    expect(await json(await upload(mp3(), { qs: "title=%20&licence=confirmed" }))).toEqual(
      err(422, "invalid_option"),
    );
    expect(
      await json(
        await upload(new Uint8Array(15 * 1024 * 1024 + 1), { qs: "title=%20&licence=confirmed" }),
      ),
    ).toEqual(err(422, "invalid_option"));
  });

  it("super-admin token: the preflight answers 422 not_allowed, never 403", async () => {
    fakeAuth([], true);
    reserveLoungeUpload.mockResolvedValueOnce(refuse(422, "not_allowed"));
    expect(await json(await upload(mp3()))).toEqual(err(422, "not_allowed"));
    expect(reserveLoungeUpload.mock.calls[0]![3]).toBe("super_admin");
  });

  it("uploadToLounge throws: the reservation is released and the error propagates", async () => {
    uploadToLounge.mockRejectedValueOnce(new Error("boom"));
    expect((await upload(mp3())).status).toBe(500);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("no pool is 503 before the preflight", async () => {
    getPool.mockImplementation(() => null);
    expect(await json(await upload(mp3()))).toEqual(err(503, "unavailable"));
    expect(reserveLoungeUpload).not.toHaveBeenCalled();
  });
});
