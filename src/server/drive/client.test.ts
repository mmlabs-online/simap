import { describe, expect, it, vi } from "vitest";
import { MUSIC_LIMITS } from "@/lib/music/types";
import { IMAGE_LIMITS } from "@/lib/validate/png";
import { PHOTO_LIMITS } from "@/lib/validate/photo";
import {
  DRIVE_LARGE_MAX_BYTES,
  DRIVE_MAX_BYTES,
  DriveError,
  createDriveClient,
  type DriveCode,
} from "./client";

const CLIENT_SECRET = "SECRET-SENTINEL-client-secret";
const REFRESH = "SECRET-SENTINEL-refresh-token";
const ACCESS = "SECRET-SENTINEL-access-token";
const GOOGLE_MSG = "SENSITIVE google message";
const config = {
  clientId: "123-abc.apps.googleusercontent.com",
  clientSecret: CLIENT_SECRET,
  refreshToken: REFRESH,
  folderId: "ROOTFOLDER1234",
};
const FILE = "FILEID1234567";
const ORG = "11111111-1111-4111-8111-111111111111";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

type Call = { url: string; init: RequestInit };
type Reply = Response | Error | ((c: Call) => Response | Promise<Response>);

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });
const tokenOk = (expires_in = 3600) => json({ access_token: ACCESS, expires_in });
const gerr = (status: number, reason: string) =>
  json({ error: { errors: [{ reason, message: GOOGLE_MSG }], message: GOOGLE_MSG } }, status);

/** Fake fetch: replies are consumed in order; token requests get a token unless `routes` handles them. */
function setup(replies: Reply[]) {
  const calls: Call[] = [];
  const logs: Record<string, unknown>[] = [];
  const sleeps: number[] = [];
  let clock = 1_000_000;
  const queue = [...replies];
  const fakeFetch = (async (url: string, init: RequestInit) => {
    const call = { url: String(url), init };
    calls.push(call);
    if (call.url === TOKEN_URL && queue.length === 0) return tokenOk();
    const r = queue.shift();
    if (!r) throw new Error("no reply queued");
    if (r instanceof Error) throw r;
    return typeof r === "function" ? r(call) : r;
  }) as unknown as typeof fetch;
  const client = createDriveClient({
    config,
    fetch: fakeFetch,
    now: () => clock,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    random: () => 0,
    log: (e) => logs.push(e),
  });
  const api = calls;
  return {
    client,
    calls: api,
    logs,
    sleeps,
    advance: (ms: number) => {
      clock += ms;
    },
    apiCalls: () => calls.filter((c) => c.url !== TOKEN_URL),
    tokenCalls: () => calls.filter((c) => c.url === TOKEN_URL),
  };
}

async function codeOf(p: Promise<unknown>): Promise<DriveCode> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(DriveError);
    return (e as DriveError).code;
  }
  throw new Error("expected rejection");
}

const bytes = (n: number) => new Uint8Array(n).fill(7);

describe("token refresh", () => {
  it("POSTs a form body to the token URL, caches until expires_in - 60 s, then refreshes", async () => {
    const s = setup([tokenOk(3600), json({}), json({}), tokenOk(3600), json({})]);
    await s.client.deleteFile(FILE);
    expect(s.tokenCalls()).toHaveLength(1);
    const t = s.tokenCalls()[0];
    expect(t.init.method).toBe("POST");
    const form = new URLSearchParams(String(t.init.body));
    expect(Object.fromEntries(form)).toEqual({
      client_id: config.clientId,
      client_secret: CLIENT_SECRET,
      refresh_token: REFRESH,
      grant_type: "refresh_token",
    });
    expect((s.apiCalls()[0].init.headers as Record<string, string>).authorization).toBe(
      `Bearer ${ACCESS}`,
    );
    s.advance(3_539_000);
    await s.client.deleteFile(FILE);
    expect(s.tokenCalls()).toHaveLength(1);
    s.advance(2_000);
    await s.client.deleteFile(FILE);
    expect(s.tokenCalls()).toHaveLength(2);
  });

  it("concurrent calls share one refresh (single-flight)", async () => {
    const s = setup([tokenOk(), json({}), json({}), json({})]);
    await Promise.all([
      s.client.deleteFile(FILE),
      s.client.deleteFile(FILE),
      s.client.deleteFile(FILE),
    ]);
    expect(s.tokenCalls()).toHaveLength(1);
  });

  it("invalid_grant → drive_auth, 60 s cooldown without fetch; inflight cleared so waiters reject", async () => {
    const grant = () => json({ error: "invalid_grant", error_description: GOOGLE_MSG }, 400);
    const bad = setup([grant(), grant()]);
    const waiters = [codeOf(bad.client.deleteFile(FILE)), codeOf(bad.client.deleteFile(FILE))];
    expect(await Promise.all(waiters)).toEqual(["drive_auth", "drive_auth"]);
    expect(bad.tokenCalls()).toHaveLength(1);
    const before = bad.calls.length;
    expect(await codeOf(bad.client.deleteFile(FILE))).toBe("drive_auth");
    expect(bad.calls.length).toBe(before);
    expect(bad.logs[0]).toMatchObject({ op: "token", reason: "invalid_grant", status: 400 });
    // after the cooldown a new refresh is attempted (inflight was cleared)
    bad.advance(61_000);
    expect(await codeOf(bad.client.deleteFile(FILE))).toBe("drive_auth");
    expect(bad.calls.length).toBe(before + 1);
  });

  it("token 5xx retried up to 3 then drive_unavailable; 429 → drive_rate_limited; redirect and bad body → drive_bad_response", async () => {
    const a = setup([json({}, 500), json({}, 502), json({}, 503)]);
    expect(await codeOf(a.client.deleteFile(FILE))).toBe("drive_unavailable");
    expect(a.tokenCalls()).toHaveLength(3);
    expect(a.sleeps).toEqual([500, 1000]);

    const b = setup([json({}, 429, { "retry-after": "2" }), json({}, 429), json({}, 429)]);
    expect(await codeOf(b.client.deleteFile(FILE))).toBe("drive_rate_limited");
    expect(b.sleeps[0]).toBe(2000);

    const c = setup([new Response(null, { status: 302, headers: { location: "https://x.test" } })]);
    expect(await codeOf(c.client.deleteFile(FILE))).toBe("drive_bad_response");

    const d = setup([json({ expires_in: 3600 })]);
    expect(await codeOf(d.client.deleteFile(FILE))).toBe("drive_bad_response");
    const e = setup([new Response("not json", { status: 200 })]);
    expect(await codeOf(e.client.deleteFile(FILE))).toBe("drive_bad_response");
  });
});

describe("createFile", () => {
  it("sends a multipart body (metadata with parents + appProperties, then bytes) to the upload endpoint", async () => {
    const s = setup([tokenOk(), json({ id: "NEWFILE123456", size: "3", mimeType: "image/png" })]);
    const out = await s.client.createFile({
      name: "a.png",
      mimeType: "image/png",
      bytes: new Uint8Array([1, 2, 3]),
      parentId: "PARENTFOLDER1",
      appProperties: { app: "simap", orgId: ORG },
    });
    expect(out).toEqual({ id: "NEWFILE123456", size: 3, mimeType: "image/png" });
    const c = s.apiCalls()[0];
    expect(c.url).toBe(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,size,mimeType",
    );
    expect(c.init.method).toBe("POST");
    const ct = (c.init.headers as Record<string, string>)["content-type"];
    const boundary = /^multipart\/related; boundary=(simap[0-9a-f]{24})$/.exec(ct)?.[1];
    expect(boundary).toBeTruthy();
    const raw = Buffer.from(c.init.body as Uint8Array).toString("latin1");
    const parts = raw.split(`--${boundary}`);
    expect(parts[1]).toContain("Content-Type: application/json; charset=UTF-8");
    const meta = JSON.parse(parts[1].split("\r\n\r\n")[1]);
    expect(meta).toEqual({
      name: "a.png",
      mimeType: "image/png",
      parents: ["PARENTFOLDER1"],
      appProperties: { app: "simap", orgId: ORG },
    });
    expect(parts[2]).toBe("\r\nContent-Type: image/png\r\n\r\n\x01\x02\x03\r\n");
    expect(parts[3]).toBe("--");
  });

  it("is never retried on 5xx or network error; 401 refreshes and retries once", async () => {
    const a = setup([tokenOk(), json({}, 500)]);
    expect(
      await codeOf(a.client.createFile({ name: "a", mimeType: "image/png", bytes: bytes(3) })),
    ).toBe("drive_unavailable");
    expect(a.apiCalls()).toHaveLength(1);

    const b = setup([tokenOk(), new Error("boom")]);
    expect(
      await codeOf(b.client.createFile({ name: "a", mimeType: "image/png", bytes: bytes(3) })),
    ).toBe("drive_unavailable");
    expect(b.apiCalls()).toHaveLength(1);

    const c = setup([
      tokenOk(),
      gerr(401, "authError"),
      tokenOk(),
      json({ id: "NEWFILE123456", size: "3", mimeType: "image/png" }),
    ]);
    await c.client.createFile({ name: "a", mimeType: "image/png", bytes: bytes(3) });
    expect(c.tokenCalls()).toHaveLength(2);
    expect(c.apiCalls()).toHaveLength(2);
  });

  it("accepts IMAGE_LIMITS.maxBytes bytes; DRIVE_MAX_BYTES covers them", async () => {
    expect(DRIVE_MAX_BYTES).toBeGreaterThanOrEqual(IMAGE_LIMITS.maxBytes);
    const s = setup([
      tokenOk(),
      json({ id: "NEWFILE123456", size: String(IMAGE_LIMITS.maxBytes), mimeType: "image/png" }),
    ]);
    const out = await s.client.createFile({
      name: "a",
      mimeType: "image/png",
      bytes: bytes(IMAGE_LIMITS.maxBytes),
    });
    expect(out.id).toBe("NEWFILE123456");
  });

  it("accepts PHOTO_LIMITS.maxBytes bytes; DRIVE_MAX_BYTES covers them", async () => {
    expect(DRIVE_MAX_BYTES).toBeGreaterThanOrEqual(PHOTO_LIMITS.maxBytes);
    const s = setup([
      tokenOk(),
      json({ id: "NEWFILE123456", size: String(PHOTO_LIMITS.maxBytes), mimeType: "image/jpeg" }),
    ]);
    const out = await s.client.createFile({
      name: "a",
      mimeType: "image/jpeg",
      bytes: bytes(PHOTO_LIMITS.maxBytes),
    });
    expect(out.id).toBe("NEWFILE123456");
  });

  it("DRIVE_LARGE_MAX_BYTES is not below the music per-file cap", () => {
    expect(DRIVE_LARGE_MAX_BYTES).toBeGreaterThanOrEqual(MUSIC_LIMITS.fileBytes);
  });

  it("createFile: maxBytes raises the cap up to DRIVE_LARGE_MAX_BYTES; default cap unchanged", async () => {
    const mime = "audio/mpeg";
    const a = setup([]);
    expect(
      await codeOf(
        a.client.createFile({ name: "a", mimeType: mime, bytes: bytes(DRIVE_MAX_BYTES + 1) }),
      ),
    ).toBe("drive_too_large");
    const big = DRIVE_LARGE_MAX_BYTES;
    const b = setup([tokenOk(), json({ id: "NEWFILE123456", size: String(big), mimeType: mime })]);
    const out = await b.client.createFile({
      name: "a",
      mimeType: mime,
      bytes: bytes(big),
      maxBytes: big,
    });
    expect(out.id).toBe("NEWFILE123456");
    const c = setup([]);
    expect(
      await codeOf(
        c.client.createFile({
          name: "a",
          mimeType: mime,
          bytes: bytes(big + 1),
          maxBytes: big * 2,
        }),
      ),
    ).toBe("drive_too_large");
    expect(c.calls).toHaveLength(0);
  });

  it("createFile: timeoutMs overrides the upload timeout", async () => {
    const spy = vi.spyOn(globalThis, "setTimeout");
    try {
      const s = setup([
        tokenOk(),
        json({ id: "NEWFILE123456", size: "1", mimeType: "audio/mpeg" }),
      ]);
      await s.client.createFile({
        name: "a",
        mimeType: "audio/mpeg",
        bytes: bytes(1),
        timeoutMs: 123_457,
      });
      expect(spy.mock.calls.some((c) => c[1] === 123_457)).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });

  it("rejects too large, bad mime and a response id that is not a valid id", async () => {
    const a = setup([]);
    expect(
      await codeOf(
        a.client.createFile({
          name: "a",
          mimeType: "image/png",
          bytes: bytes(DRIVE_MAX_BYTES + 1),
        }),
      ),
    ).toBe("drive_too_large");
    expect(
      await codeOf(a.client.createFile({ name: "a", mimeType: "image/png\r\nx", bytes: bytes(1) })),
    ).toBe("drive_bad_response");
    expect(
      await codeOf(
        a.client.createFile({ name: "a", mimeType: "image/png", bytes: bytes(1), parentId: "a/b" }),
      ),
    ).toBe("drive_invalid_id");
    expect(a.calls).toHaveLength(0);

    const b = setup([tokenOk(), json({ id: "../x", size: "1" })]);
    expect(
      await codeOf(b.client.createFile({ name: "a", mimeType: "image/png", bytes: bytes(1) })),
    ).toBe("drive_bad_response");
  });
});

describe("getFile", () => {
  it("GETs files/<id>?alt=media and returns bytes and content type", async () => {
    const s = setup([
      tokenOk(),
      new Response(new Uint8Array([9, 8, 7]), { headers: { "content-type": "image/png" } }),
    ]);
    const out = await s.client.getFile(FILE);
    expect(Array.from(out.bytes)).toEqual([9, 8, 7]);
    expect(out.contentType).toBe("image/png");
    const c = s.apiCalls()[0];
    expect(c.url).toBe(`https://www.googleapis.com/drive/v3/files/${FILE}?alt=media`);
    expect(c.init.method).toBe("GET");
  });

  it("body above the cap → drive_too_large (stream cancelled); content-length above the cap too", async () => {
    let cancelled = false;
    const big = new ReadableStream<Uint8Array>({
      pull(c) {
        c.enqueue(bytes(40 * 1024));
      },
      cancel() {
        cancelled = true;
      },
    });
    const a = setup([tokenOk(), new Response(big)]);
    expect(await codeOf(a.client.getFile(FILE))).toBe("drive_too_large");
    expect(cancelled).toBe(true);

    const b = setup([
      tokenOk(),
      new Response(bytes(10), { headers: { "content-length": String(DRIVE_MAX_BYTES + 1) } }),
    ]);
    expect(await codeOf(b.client.getFile(FILE))).toBe("drive_too_large");
  });
});

describe("deleteFile", () => {
  it("DELETEs files/<id>; 404 resolves; 500 is retried then drive_unavailable", async () => {
    const a = setup([tokenOk(), new Response(null, { status: 204 })]);
    await a.client.deleteFile(FILE);
    expect(a.apiCalls()[0].url).toBe(`https://www.googleapis.com/drive/v3/files/${FILE}`);
    expect(a.apiCalls()[0].init.method).toBe("DELETE");

    const b = setup([tokenOk(), gerr(404, "notFound")]);
    await expect(b.client.deleteFile(FILE)).resolves.toBeUndefined();

    const c = setup([tokenOk(), json({}, 500), json({}, 500), json({}, 500)]);
    expect(await codeOf(c.client.deleteFile(FILE))).toBe("drive_unavailable");
    expect(c.apiCalls()).toHaveLength(3);
  });
});

describe("status mapping", () => {
  const run = (replies: Reply[]) => {
    const s = setup([tokenOk(), ...replies]);
    return codeOf(s.client.getFile(FILE));
  };

  it("maps Google failures to fixed codes", async () => {
    expect(await run([gerr(401, "authError"), tokenOk(), gerr(401, "authError")])).toBe(
      "drive_auth",
    );
    expect(await run([gerr(403, "insufficientFilePermissions")])).toBe("drive_forbidden");
    expect(
      await run([
        gerr(403, "rateLimitExceeded"),
        gerr(403, "rateLimitExceeded"),
        gerr(403, "rateLimitExceeded"),
      ]),
    ).toBe("drive_rate_limited");
    expect(await run([gerr(404, "notFound")])).toBe("drive_not_found");
    expect(await run([gerr(429, "x"), gerr(429, "x"), gerr(429, "x")])).toBe("drive_rate_limited");
    expect(await run([json({}, 500), json({}, 500), json({}, 500)])).toBe("drive_unavailable");
    expect(await run([gerr(400, "x")])).toBe("drive_bad_response");
    expect(await run([new Error("net"), new Error("net"), new Error("net")])).toBe(
      "drive_unavailable",
    );
  });
});

describe("ids and fetch options", () => {
  it("an invalid file id throws drive_invalid_id without calling fetch", async () => {
    const s = setup([]);
    for (const id of [undefined, "", "../x", "a b", "a".repeat(9), "a".repeat(201)]) {
      expect(await codeOf(s.client.getFile(id as unknown as string))).toBe("drive_invalid_id");
      expect(await codeOf(s.client.deleteFile(id as unknown as string))).toBe("drive_invalid_id");
    }
    expect(s.calls).toHaveLength(0);
  });

  it("every fetch has cache no-store and redirect manual (media: follow)", async () => {
    const s = setup([tokenOk(), new Response(bytes(2)), new Response(null, { status: 204 })]);
    await s.client.getFile(FILE);
    await s.client.deleteFile(FILE);
    expect(s.calls.map((c) => [c.init.cache, c.init.redirect])).toEqual([
      ["no-store", "manual"],
      ["no-store", "follow"],
      ["no-store", "manual"],
    ]);
  });
});

describe("findOrgFolders", () => {
  it("builds q only from validated ids and pages through results", async () => {
    const s = setup([
      tokenOk(),
      json({
        files: [{ id: "FOLDERAAAAAA1", createdTime: "2026-01-02T00:00:00.000Z" }],
        nextPageToken: "NEXT",
      }),
      json({ files: [{ id: "FOLDERBBBBBB2" }] }),
    ]);
    const out = await s.client.findOrgFolders(ORG);
    expect(out).toEqual([
      { id: "FOLDERAAAAAA1", createdTime: Date.parse("2026-01-02T00:00:00.000Z") },
      { id: "FOLDERBBBBBB2", createdTime: null },
    ]);
    const u = new URL(s.apiCalls()[0].url);
    expect(u.searchParams.get("q")).toContain(
      `appProperties has { key='orgId' and value='${ORG}' }`,
    );
    expect(u.searchParams.get("q")).toContain(`'${config.folderId}' in parents`);
    expect(u.searchParams.get("pageSize")).toBe("100");
    expect(new URL(s.apiCalls()[1].url).searchParams.get("pageToken")).toBe("NEXT");
  });

  it("a non-uuid org throws drive_invalid_id without fetch; more than 10 pages → drive_bad_response", async () => {
    const s = setup([]);
    for (const o of [
      "x",
      "' or 1=1",
      "AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA",
      "00000000-0000-0000-0000-000000000000",
    ]) {
      expect(await codeOf(s.client.findOrgFolders(o))).toBe("drive_invalid_id");
    }
    expect(s.calls).toHaveLength(0);

    const pages = Array.from({ length: 11 }, () => json({ files: [], nextPageToken: "N" }));
    const p = setup([tokenOk(), ...pages]);
    expect(await codeOf(p.client.findOrgFolders(ORG))).toBe("drive_bad_response");
    expect(p.apiCalls()).toHaveLength(10);
  });
});

describe("failure shape", () => {
  it("every failure path: error and log shape carry no secret, token or Google text", async () => {
    const scenarios: Reply[][] = [
      [tokenOk(), gerr(401, "authError"), tokenOk(), gerr(401, "authError")],
      [tokenOk(), gerr(403, "insufficientFilePermissions")],
      [
        tokenOk(),
        gerr(403, "rateLimitExceeded"),
        gerr(403, "rateLimitExceeded"),
        gerr(429, "weird"),
      ],
      [tokenOk(), gerr(404, "notFound")],
      [tokenOk(), gerr(500, "backendError"), gerr(500, "backendError"), gerr(500, "backendError")],
      [tokenOk(), gerr(400, "madeUp")],
      [tokenOk(), new Error(`${GOOGLE_MSG} ${ACCESS}`), new Error("x"), new Error("x")],
      [json({ error: "invalid_grant", error_description: GOOGLE_MSG }, 400)],
      [tokenOk(), json({ error: { message: GOOGLE_MSG } }, 400)],
    ];
    const reasons = new Set([
      "invalid_grant",
      "invalid_client",
      "unauthorized_client",
      "rateLimitExceeded",
      "userRateLimitExceeded",
      "storageQuotaExceeded",
      "insufficientFilePermissions",
      "notFound",
      "cannotAddParent",
      "authError",
      "backendError",
      "other",
    ]);
    for (const replies of scenarios) {
      const s = setup(replies);
      let err: unknown;
      try {
        await s.client.getFile(FILE);
      } catch (e) {
        err = e;
      }
      expect(err).toBeInstanceOf(DriveError);
      const e = err as DriveError;
      expect(Object.getOwnPropertyNames(e).filter((k) => k !== "stack")).toEqual(
        expect.arrayContaining(["message", "code"]),
      );
      for (const k of Object.getOwnPropertyNames(e)) {
        expect(["stack", "message", "name", "code", "status"]).toContain(k);
      }
      expect(e.message).toBe(e.code);
      expect("cause" in e).toBe(false);
      const text = [String(e), e.message, ...s.logs.map((l) => JSON.stringify(l))].join("|");
      for (const secret of [
        CLIENT_SECRET,
        REFRESH,
        ACCESS,
        GOOGLE_MSG,
        "https://",
        "authorization",
      ]) {
        expect(text).not.toContain(secret);
      }
      expect(s.logs.length).toBeGreaterThan(0);
      for (const l of s.logs) {
        expect(
          Object.keys(l).every((k) => ["event", "op", "status", "code", "reason"].includes(k)),
        ).toBe(true);
        expect(l.event).toBe("drive");
        if (l.reason !== undefined) expect(reasons.has(l.reason as string)).toBe(true);
      }
    }
  });
});

describe("openFile", () => {
  const url = `https://www.googleapis.com/drive/v3/files/${FILE}?alt=media`;
  const withLen = (n: number, body: BodyInit | null, extra: Record<string, string> = {}) =>
    new Response(body, { headers: { "content-length": String(n), ...extra } });
  /** An upstream body that errors when the fetch signal aborts and counts pulls. */
  const upstream = (
    chunks: number[],
    call: Call,
    st: { pulls: number; cancelled: boolean; stall?: boolean },
  ) => {
    const q = [...chunks];
    return new ReadableStream<Uint8Array>(
      {
        start(c) {
          call.init.signal?.addEventListener("abort", () => c.error(new Error("aborted")));
        },
        pull(c) {
          st.pulls++;
          if (st.stall) return new Promise(() => {});
          const n = q.shift();
          if (n === undefined) c.close();
          else c.enqueue(bytes(n));
        },
        cancel() {
          st.cancelled = true;
        },
      },
      { highWaterMark: 0 },
    );
  };
  const drain = async (s: ReadableStream<Uint8Array>) => {
    const out: number[] = [];
    const r = s.getReader();
    for (;;) {
      const { done, value } = await r.read();
      if (done) return out;
      out.push(value.byteLength);
    }
  };
  const open = (
    s: ReturnType<typeof setup>,
    o: Partial<Parameters<typeof s.client.openFile>[1]> = {},
  ) => s.client.openFile(FILE, { expectedBytes: 6, ...o });

  it("GETs files/<id>?alt=media with bearer, identity encoding, redirect follow, no-store", async () => {
    const s = setup([tokenOk(), withLen(6, bytes(6))]);
    await open(s);
    const c = s.apiCalls()[0];
    expect(c.url).toBe(url);
    expect(c.init.method).toBe("GET");
    expect(c.init.headers).toEqual({
      authorization: `Bearer ${ACCESS}`,
      "accept-encoding": "identity",
    });
    expect(c.init.redirect).toBe("follow");
    expect(c.init.cache).toBe("no-store");
  });

  it("streams the exact bytes when the total equals expectedBytes", async () => {
    const st = { pulls: 0, cancelled: false };
    const s = setup([tokenOk(), (c) => withLen(6, upstream([2, 4], c, st))]);
    expect(await drain((await open(s)).body)).toEqual([2, 4]);
  });

  it("upstream chunks are pulled only on downstream reads (no read-ahead)", async () => {
    const st = { pulls: 0, cancelled: false };
    const s = setup([tokenOk(), (c) => withLen(6, upstream([1, 1, 1, 1, 1, 1], c, st))]);
    const { body } = await open(s);
    await new Promise((r) => setTimeout(r, 5));
    expect(st.pulls).toBeLessThanOrEqual(1);
    const r = body.getReader();
    for (let n = 1; n <= 3; n++) {
      await r.read();
      expect(st.pulls).toBeLessThanOrEqual(n + 1);
    }
  });

  it("cancel on the returned stream cancels the upstream body and aborts the fetch signal", async () => {
    const st = { pulls: 0, cancelled: false };
    let signal: AbortSignal | null | undefined;
    const s = setup([
      tokenOk(),
      (c) => {
        signal = c.init.signal;
        return withLen(6, upstream([3, 3], c, st));
      },
    ]);
    const { body } = await open(s);
    const r = body.getReader();
    await r.read();
    await r.cancel();
    expect(st.cancelled).toBe(true);
    expect(signal?.aborted).toBe(true);
  });

  it("aborting the caller signal mid-stream aborts the upstream fetch and errors the stream", async () => {
    const st = { pulls: 0, cancelled: false };
    let signal: AbortSignal | null | undefined;
    const s = setup([
      tokenOk(),
      (c) => {
        signal = c.init.signal;
        return withLen(6, upstream([3, 3], c, st));
      },
    ]);
    const ctl = new AbortController();
    const { body } = await open(s, { signal: ctl.signal });
    const r = body.getReader();
    await r.read();
    ctl.abort();
    expect(signal?.aborted).toBe(true);
    await expect(r.read()).rejects.toMatchObject({ code: "drive_unavailable" });
  });

  it("caller signal already aborted → rejects drive_unavailable with no fetch", async () => {
    const s = setup([]);
    expect(await codeOf(open(s, { signal: AbortSignal.abort() }))).toBe("drive_unavailable");
    expect(s.calls).toHaveLength(0);
  });

  it("more bytes than expectedBytes → stream errors drive_too_large and upstream is cancelled", async () => {
    const st = { pulls: 0, cancelled: false };
    const s = setup([tokenOk(), (c) => withLen(6, upstream([4, 4], c, st))]);
    const { body } = await open(s);
    await expect(drain(body)).rejects.toMatchObject({ code: "drive_too_large" });
    expect(st.cancelled).toBe(true);
  });

  it("upstream ends short → stream errors drive_bad_response", async () => {
    const st = { pulls: 0, cancelled: false };
    const s = setup([tokenOk(), (c) => withLen(6, upstream([4], c, st))]);
    await expect(drain((await open(s)).body)).rejects.toMatchObject({
      code: "drive_bad_response",
    });
  });

  it("missing or different content-length, or a null body → drive_bad_response, body cancelled, no retry", async () => {
    const st = { pulls: 0, cancelled: false };
    const cases: Reply[] = [
      (c) => new Response(upstream([6], c, st)),
      (c) => withLen(7, upstream([6], c, st)),
      withLen(6, null),
    ];
    for (const reply of cases) {
      const s = setup([tokenOk(), reply]);
      expect(await codeOf(open(s))).toBe("drive_bad_response");
      expect(s.apiCalls()).toHaveLength(1);
    }
    expect(st.cancelled).toBe(true);
  });

  it("idle timeout aborts upstream and errors drive_unavailable", async () => {
    vi.useFakeTimers();
    try {
      const st = { pulls: 0, cancelled: false, stall: true };
      let signal: AbortSignal | null | undefined;
      const s = setup([
        tokenOk(),
        (c) => {
          signal = c.init.signal;
          return withLen(6, upstream([6], c, st));
        },
      ]);
      const { body } = await open(s, { idleTimeoutMs: 1000 });
      const read = body.getReader().read();
      const assertion = expect(read).rejects.toMatchObject({ code: "drive_unavailable" });
      await vi.advanceTimersByTimeAsync(1001);
      await assertion;
      expect(signal?.aborted).toBe(true);
      expect(st.cancelled).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("header timeout aborts the attempt and retries; after 3 attempts drive_unavailable", async () => {
    vi.useFakeTimers();
    try {
      const hang: Reply = (c) =>
        new Promise<Response>((_, rej) =>
          c.init.signal?.addEventListener("abort", () => rej(new Error("aborted"))),
        );
      const s = setup([tokenOk(), hang, hang, hang]);
      const p = codeOf(open(s, { headerTimeoutMs: 1000 }));
      await vi.advanceTimersByTimeAsync(3000);
      expect(await p).toBe("drive_unavailable");
      expect(s.apiCalls()).toHaveLength(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("503 then 200 is retried and streams; 429 x3 → drive_rate_limited", async () => {
    const a = setup([tokenOk(), json({}, 503), withLen(6, bytes(6))]);
    expect(await drain((await open(a)).body)).toEqual([6]);
    expect(a.apiCalls()).toHaveLength(2);
    const b = setup([tokenOk(), json({}, 429), json({}, 429), json({}, 429)]);
    expect(await codeOf(open(b))).toBe("drive_rate_limited");
  });

  it("no retry after headers: a mid-stream upstream error errors the stream and fetch is called once", async () => {
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        c.error(new Error("boom"));
      },
    });
    const s = setup([tokenOk(), withLen(6, body)]);
    await expect(drain((await open(s)).body)).rejects.toMatchObject({ code: "drive_unavailable" });
    expect(s.apiCalls()).toHaveLength(1);
  });

  it("401 refreshes the token and retries once; a second 401 → drive_auth", async () => {
    const a = setup([tokenOk(), json({}, 401), tokenOk(), withLen(6, bytes(6))]);
    await open(a);
    expect(a.tokenCalls()).toHaveLength(2);
    const b = setup([tokenOk(), json({}, 401), tokenOk(), json({}, 401)]);
    expect(await codeOf(open(b))).toBe("drive_auth");
  });

  it("404 → drive_not_found; 403 rateLimitExceeded → drive_rate_limited; 403 other → drive_forbidden", async () => {
    expect(await codeOf(open(setup([tokenOk(), gerr(404, "notFound")])))).toBe("drive_not_found");
    expect(
      await codeOf(
        open(
          setup([
            tokenOk(),
            gerr(403, "rateLimitExceeded"),
            gerr(403, "rateLimitExceeded"),
            gerr(403, "rateLimitExceeded"),
          ]),
        ),
      ),
    ).toBe("drive_rate_limited");
    expect(await codeOf(open(setup([tokenOk(), gerr(403, "insufficientFilePermissions")])))).toBe(
      "drive_forbidden",
    );
  });

  it("an error body larger than 4 KiB is not read past the bound (body cancelled)", async () => {
    let cancelled = false;
    let pulls = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        pulls++;
        c.enqueue(bytes(4096));
      },
      cancel() {
        cancelled = true;
      },
    });
    const s = setup([tokenOk(), new Response(body, { status: 404 })]);
    expect(await codeOf(open(s))).toBe("drive_not_found");
    expect(cancelled).toBe(true);
    expect(pulls).toBeLessThanOrEqual(2);
  });

  it("input guards: invalid id, bad or too large expectedBytes → no fetch", async () => {
    const s = setup([]);
    expect(await codeOf(s.client.openFile("a/b", { expectedBytes: 6 }))).toBe("drive_invalid_id");
    for (const n of [0, -1, 1.5, NaN, Infinity]) {
      expect(await codeOf(open(s, { expectedBytes: n }))).toBe("drive_bad_response");
    }
    expect(await codeOf(open(s, { expectedBytes: DRIVE_LARGE_MAX_BYTES + 1 }))).toBe(
      "drive_too_large",
    );
    expect(s.calls).toHaveLength(0);
  });

  it("log entries hold only event/op/code/status/reason (no URL, id or token)", async () => {
    const s = setup([tokenOk(), gerr(503, "backendError"), gerr(404, "notFound")]);
    await codeOf(open(s));
    const text = JSON.stringify(s.logs);
    for (const bad of [FILE, ACCESS, "https://", GOOGLE_MSG]) expect(text).not.toContain(bad);
    expect(s.logs.length).toBeGreaterThan(0);
    for (const l of s.logs) {
      expect(
        Object.keys(l).every((k) => ["event", "op", "status", "code", "reason"].includes(k)),
      ).toBe(true);
    }
  });
});
