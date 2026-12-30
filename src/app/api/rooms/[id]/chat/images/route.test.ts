import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jpegOf, pngChunk, pngOf } from "@/test/photo-fixtures";

const getPool = vi.fn<() => unknown>(() => ({}));
const postImageMessage = vi.fn();
const after = vi.fn();
const verifyChatToken = vi.fn();
vi.mock("@/server/turnstile/verify", () => ({
  verifyChatToken: (...a: unknown[]) => verifyChatToken(...a),
}));
vi.mock("next/server", () => ({ after: (cb: () => unknown) => after(cb) }));
const isMuted = vi.fn<(...a: unknown[]) => Promise<boolean>>();
vi.mock("@/server/chat/mute-state", () => ({ isMuted: (...a: unknown[]) => isMuted(...a) }));
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
const postMessage = vi.fn();
vi.mock("@/server/chat/chat", () => ({
  listMessages: vi.fn(),
  postMessage: (...a: unknown[]) => postMessage(...a),
}));
vi.mock("@/server/push/send", () => ({ sendMentionPushes: vi.fn() }));
vi.mock("@/server/chat/images", () => ({
  postImageMessage: (...a: unknown[]) => postImageMessage(...a),
}));

const { POST } = await import("./route");
const { POST: postText } = await import("../route");

const ISSUER = "https://api.mmlabs.online";
const ID = "5b0c9a4e-1f3d-4c6a-9d2e-7a8b1c2d3e4f";
const RID = "7c1f4b2a-3d5e-4f60-8a7b-9c0d1e2f3a4b";

const fakeAuth = () => {
  vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
  globalThis.__simapAuth = {
    issuer: ISSUER,
    deps: {
      verifier: {
        verify: async () => ({
          ok: true,
          identity: { sub: "s1", email: "a@example.com", org: "o1", orgRoles: ["simap:user"] },
        }),
      },
      memberGate: async () => "active",
      log: () => {},
    },
  };
};

const post = (
  body: BodyInit | null,
  o: { id?: string; qs?: string; type?: string | null; headers?: Record<string, string> } = {},
) => {
  const id = o.id ?? ID;
  const headers: Record<string, string> = { authorization: "Bearer t", ...o.headers };
  if (o.type !== null) headers["content-type"] = o.type ?? "image/png";
  return POST(
    new Request(`http://x/api/rooms/${id}/chat/images${o.qs ?? `?requestId=${RID}`}`, {
      method: "POST",
      body,
      headers,
    }),
    { params: Promise.resolve({ id }) },
  );
};

const refused = (extra: object = {}) => ({
  ok: false,
  status: 422,
  code: "not_allowed",
  ...extra,
});
const body = (b: Uint8Array) => b as unknown as BodyInit;
const code = async (r: Response) => ((await r.json()) as { error: { code: string } }).error.code;

beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  postImageMessage.mockReset();
  after.mockReset();
  verifyChatToken.mockReset();
  isMuted.mockReset();
  isMuted.mockResolvedValue(false);
  globalThis.__simapChatCheckLimiter = undefined;
  fakeAuth();
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("POST /api/rooms/[id]/chat/images", () => {
  it("bad room id is 404", async () => {
    expect((await post(body(pngOf(8, 8)), { id: "nope" })).status).toBe(404);
    expect(postImageMessage).not.toHaveBeenCalled();
  });

  it("requestId missing / malformed / twice / extra key is 422 invalid_request", async () => {
    for (const qs of [
      "",
      "?requestId=nope",
      `?requestId=${RID}&requestId=${RID}`,
      `?requestId=${RID}&x=1`,
    ]) {
      const r = await post(body(pngOf(8, 8)), { qs });
      expect(r.status).toBe(422);
      expect(await code(r)).toBe("invalid_request");
    }
    expect(getPool).not.toHaveBeenCalled();
    expect(postImageMessage).not.toHaveBeenCalled();
  });

  it("wrong or missing content type is 422 image_invalid", async () => {
    for (const type of ["image/webp", "image/gif", "text/plain", null]) {
      const r = await post(body(pngOf(8, 8)), { type });
      expect(r.status).toBe(422);
      expect(await code(r)).toBe("image_invalid");
    }
    expect(postImageMessage).not.toHaveBeenCalled();
  });

  it("empty body is 422 image_invalid", async () => {
    const r = await post(null);
    expect(r.status).toBe(422);
    expect(await code(r)).toBe("image_invalid");
  });

  it("content-length over 1 MB is 422 image_too_large and the body is not read", async () => {
    const req = new Request(`http://x/api/rooms/${ID}/chat/images?requestId=${RID}`, {
      method: "POST",
      body: new Uint8Array(1),
      headers: {
        authorization: "Bearer t",
        "content-type": "image/png",
        "content-length": "1048577",
      },
    });
    const res = await POST(req, { params: Promise.resolve({ id: ID }) });
    expect(res.status).toBe(422);
    expect(await code(res)).toBe("image_too_large");
    expect(postImageMessage).not.toHaveBeenCalled();
    expect(getPool).not.toHaveBeenCalled();
  });

  it("streamed over 1 MB without content-length is 422 image_too_large and the stream is cancelled", async () => {
    const cancel = vi.fn();
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(ctl) {
        sent += 600_000;
        ctl.enqueue(new Uint8Array(600_000));
      },
      cancel,
    });
    const req = new Request(`http://x/api/rooms/${ID}/chat/images?requestId=${RID}`, {
      method: "POST",
      body: stream,
      duplex: "half",
      headers: { authorization: "Bearer t", "content-type": "image/png" },
    } as RequestInit);
    const res = await POST(req, { params: Promise.resolve({ id: ID }) });
    expect(res.status).toBe(422);
    expect(await code(res)).toBe("image_too_large");
    expect(cancel).toHaveBeenCalled();
    expect(sent).toBeLessThan(5_000_000);
    expect(postImageMessage).not.toHaveBeenCalled();
  });

  it("WebP / GIF / APNG / mismatch are 422 image_invalid; 2049 px is 422 image_too_large; no pool, no post", async () => {
    const apng = pngOf(8, 8, { before: [pngChunk("acTL", new Uint8Array(8))] });
    const enc = (s: string) => new TextEncoder().encode(s);
    for (const [b, type] of [
      [enc("RIFF\0\0\0\0WEBPVP8 "), "image/png"],
      [enc("GIF89a......"), "image/jpeg"],
      [apng, "image/png"],
      [jpegOf(8, 8), "image/png"],
    ] as const) {
      const r = await post(body(b), { type });
      expect(r.status).toBe(422);
      expect(await code(r)).toBe("image_invalid");
    }
    const big = await post(body(pngOf(2049, 1)));
    expect(big.status).toBe(422);
    expect(await code(big)).toBe("image_too_large");
    expect(getPool).not.toHaveBeenCalled();
    expect(postImageMessage).not.toHaveBeenCalled();
  });

  it("503 without a pool", async () => {
    getPool.mockImplementation(() => null);
    expect((await post(body(pngOf(8, 8)))).status).toBe(503);
  });

  it("calls postImageMessage with the stripped bytes and the declared mime; 201 new, 200 replay, both no-store", async () => {
    const message = { id: "7" };
    postImageMessage.mockResolvedValueOnce({ ok: true, value: { message, replay: false } });
    const input = pngOf(8, 6, {
      before: [pngChunk("tEXt", new TextEncoder().encode("a\0secret"))],
    });
    const r = await post(body(input));
    expect(r.status).toBe(201);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ message });
    const args = postImageMessage.mock.calls[0]!;
    expect(args[4]).toBe(ID);
    expect(args[5]).toMatchObject({ mime: "image/png", width: 8, height: 6 });
    expect(Buffer.from(args[5].bytes).includes(Buffer.from("secret"))).toBe(false);
    expect(args[6]).toBe(RID);
    postImageMessage.mockResolvedValueOnce({ ok: true, value: { message, replay: true } });
    const again = await post(body(input));
    expect(again.status).toBe(200);
    expect(again.headers.get("cache-control")).toBe("no-store");
  });

  it("domain refusals: 429 sets Retry-After, 409 chat_images_full, 422 room_disabled", async () => {
    postImageMessage.mockResolvedValueOnce(
      refused({ status: 429, code: "too_many_images", retryAfterS: 42 }),
    );
    const a = await post(body(pngOf(8, 8)));
    expect(a.status).toBe(429);
    expect(a.headers.get("retry-after")).toBe("42");
    expect(await code(a)).toBe("too_many_images");
    postImageMessage.mockResolvedValueOnce(refused({ status: 409, code: "chat_images_full" }));
    const b = await post(body(pngOf(8, 8)));
    expect(b.status).toBe(409);
    expect(await code(b)).toBe("chat_images_full");
    postImageMessage.mockResolvedValueOnce(refused({ code: "room_disabled" }));
    expect((await post(body(pngOf(8, 8)))).status).toBe(422);
  });

  it("never calls after() (no push for an image)", async () => {
    postImageMessage.mockResolvedValueOnce({ ok: true, value: { message: {}, replay: false } });
    await post(body(pngOf(8, 8)));
    expect(after).not.toHaveBeenCalled();
  });
});

describe("security check (D272)", () => {
  const enforce = () => {
    vi.stubEnv("TURNSTILE_CHAT_SITE_KEY", "0x4AAAAAAAsitekey000001");
    vi.stubEnv("TURNSTILE_CHAT_SECRET", "0x4AAAAAAAsecret00000000000001");
  };
  const tokened = (token: string, b = pngOf(8, 8)) =>
    post(body(b), { headers: { "x-turnstile-token": token } });

  it("a refused check never reaches postImageMessage", async () => {
    enforce();
    const missing = await post(body(pngOf(8, 8)));
    expect(missing.status).toBe(422);
    expect(await code(missing)).toBe("chat_check_required");
    verifyChatToken.mockResolvedValueOnce("unavailable");
    const down = await tokened("t1");
    expect(down.status).toBe(503);
    expect(await code(down)).toBe("chat_check_unavailable");
    expect(postImageMessage).not.toHaveBeenCalled();
  });
  it("an invalid image is refused before the check", async () => {
    enforce();
    expect((await tokened("t1", new Uint8Array([1, 2, 3]))).status).toBe(422);
    expect(verifyChatToken).not.toHaveBeenCalled();
  });
  it("a replay with a new token is 200", async () => {
    enforce();
    verifyChatToken.mockResolvedValue("ok");
    postImageMessage.mockResolvedValue({ ok: true, value: { message: { id: "7" }, replay: true } });
    expect((await tokened("t2")).status).toBe(200);
  });
  it("a replay with a used token is 422 chat_check_failed", async () => {
    enforce();
    verifyChatToken.mockResolvedValue("failed");
    const r = await tokened("t1");
    expect(r.status).toBe(422);
    expect(await code(r)).toBe("chat_check_failed");
    expect(postImageMessage).not.toHaveBeenCalled();
  });
  it("one token sent to the text and image routes at once posts once", async () => {
    enforce();
    verifyChatToken.mockResolvedValue("ok");
    postImageMessage.mockResolvedValue({ ok: true, value: { message: {}, replay: false } });
    postMessage.mockReset();
    postMessage.mockResolvedValue({ ok: true, value: { id: "8", mentions: [] } });
    const text = new Request(`http://x/api/rooms/${ID}/chat`, {
      method: "POST",
      body: JSON.stringify({ body: "hi" }),
      headers: {
        authorization: "Bearer t",
        "content-type": "application/json",
        "x-turnstile-token": "t1",
      },
    });
    const both = await Promise.all([
      tokened("t1"),
      postText(text, { params: Promise.resolve({ id: ID }) }),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 422]);
    expect(postImageMessage.mock.calls.length + postMessage.mock.calls.length).toBe(1);
    expect(verifyChatToken).toHaveBeenCalledTimes(1);
  });
});

describe("muted (D275)", () => {
  it("422 chat_muted: no token checked or used, no post; the same token works afterwards", async () => {
    vi.stubEnv("TURNSTILE_CHAT_SITE_KEY", "0x4AAAAAAAsitekey000001");
    vi.stubEnv("TURNSTILE_CHAT_SECRET", "0x4AAAAAAAsecretcanary0000000000001");
    verifyChatToken.mockResolvedValue("ok");
    postImageMessage.mockResolvedValue({ ok: true, value: { message: {}, replay: false } });
    const headers = { "x-turnstile-token": "muted-image-token" };
    isMuted.mockResolvedValue(true);
    const r = await post(body(pngOf(8, 8)), { headers });
    expect(r.status).toBe(422);
    expect(await code(r)).toBe("chat_muted");
    expect(verifyChatToken).not.toHaveBeenCalled();
    expect(postImageMessage).not.toHaveBeenCalled();
    isMuted.mockResolvedValue(false);
    expect((await post(body(pngOf(8, 8)), { headers })).status).toBe(201);
  });
});
