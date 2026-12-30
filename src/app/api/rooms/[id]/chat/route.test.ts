import { fromAvatarLook } from "@/lib/sprites/character";
import { derivedChoice, lookFromChoice } from "@/lib/sprites/pixel-look";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.fn<() => unknown>(() => ({}));
const listMessages = vi.fn();
const postMessage = vi.fn();
const after = vi.fn<(cb: () => unknown) => void>();
const verifyChatToken = vi.fn();
vi.mock("@/server/turnstile/verify", () => ({
  verifyChatToken: (...a: unknown[]) => verifyChatToken(...a),
}));
const sendMentionPushes = vi.fn<(...a: unknown[]) => Promise<void>>();
vi.mock("next/server", () => ({ after: (cb: () => unknown) => after(cb) }));
vi.mock("@/server/push/send", () => ({
  sendMentionPushes: (...a: unknown[]) => sendMentionPushes(...a),
}));
const isMuted = vi.fn<(...a: unknown[]) => Promise<boolean>>();
vi.mock("@/server/chat/mute-state", () => ({ isMuted: (...a: unknown[]) => isMuted(...a) }));
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/chat/chat", () => ({
  listMessages: (...a: unknown[]) => listMessages(...a),
  postMessage: (...a: unknown[]) => postMessage(...a),
}));

const { GET, POST } = await import("./route");

const ISSUER = "https://api.mmlabs.online";
const ID = "5b0c9a4e-1f3d-4c6a-9d2e-7a8b1c2d3e4f";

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

const authz = { authorization: "Bearer t" };
const get = (id: string, qs = "") =>
  GET(new Request(`http://x/api/rooms/${id}/chat${qs}`, { headers: authz }), {
    params: Promise.resolve({ id }),
  });
const post = (body: unknown, id = ID) =>
  POST(
    new Request(`http://x/api/rooms/${id}/chat`, {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: { "content-type": "application/json", ...authz },
    }),
    { params: Promise.resolve({ id }) },
  );

const DTO = {
  id: "7",
  author: {
    memberId: ID,
    displayName: "A",
    character: fromAvatarLook(lookFromChoice(derivedChoice("t"))),
    hasPhoto: false,
    photoVersion: 0,
  },
  createdAt: "2026-12-01T05:00:00.000000Z",
  body: "hi",
  deleted: false,
};

beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  listMessages.mockReset();
  postMessage.mockReset();
  after.mockReset();
  sendMentionPushes.mockReset();
  sendMentionPushes.mockResolvedValue(undefined);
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

describe("GET /api/rooms/[id]/chat", () => {
  it("non-uuid id -> 404, bad query -> 400, service not called", async () => {
    expect((await get("nope")).status).toBe(404);
    expect((await get(ID, "?after=1&before=2")).status).toBe(400);
    expect((await get(ID, "?limit=51")).status).toBe(400);
    expect(listMessages).not.toHaveBeenCalled();
  });
  it("200 no-store, service called with ctx.scope, sub, access and the query", async () => {
    const value = {
      roomId: ID,
      messages: [DTO],
      hasMore: false,
      canPost: true,
      deletedIds: ["3"],
      deletedCursor: "9",
      unread: 2,
      lastReadId: "4",
    };
    listMessages.mockResolvedValue({ ok: true, value });
    const r = await get(ID, "?after=5&limit=10");
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual(value);
    const a = listMessages.mock.calls[0]!;
    expect(a[1]).toEqual(expect.objectContaining({ orgId: "o1" }));
    expect(a.slice(2, 7)).toEqual(["s1", "member", "user", ID, { limit: 10, after: "5" }]);
  });
  it("deletedAfter=0 is passed to the service; a bad one -> 400", async () => {
    listMessages.mockResolvedValue({ ok: false, status: 404, code: "not_found" });
    await get(ID, "?deletedAfter=0");
    expect(listMessages.mock.calls[0]!.slice(6, 7)).toEqual([{ limit: 50, deletedAfter: "0" }]);
    expect((await get(ID, "?deletedAfter=-1")).status).toBe(400);
  });
  it("404 passes through; 503 without a pool", async () => {
    listMessages.mockResolvedValue({ ok: false, status: 404, code: "not_found" });
    expect((await get(ID)).status).toBe(404);
    getPool.mockImplementation(() => null);
    expect((await get(ID)).status).toBe(503);
  });
});

describe("POST /api/rooms/[id]/chat", () => {
  it("bad JSON or shape -> 400 invalid_request, service not called", async () => {
    for (const b of ["{nope", {}, { body: 1 }, { body: "a", x: 1 }]) {
      const r = await post(b);
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: { code: "invalid_request" } });
    }
    expect(postMessage).not.toHaveBeenCalled();
  });
  it("refused body -> 422 invalid_message, service not called", async () => {
    for (const b of ["   ", "a".repeat(501), "a\u0000b"]) {
      const r = await post({ body: b });
      expect(r.status).toBe(422);
      expect(await r.json()).toEqual({ error: { code: "invalid_message" } });
    }
    expect(postMessage).not.toHaveBeenCalled();
  });
  it("non-uuid id -> 404", async () => {
    expect((await post({ body: "hi" }, "nope")).status).toBe(404);
  });
  it("201 with the normalized body, no-store", async () => {
    postMessage.mockResolvedValue({ ok: true, value: DTO });
    const r = await post({ body: "  hi \r\n" });
    expect(r.status).toBe(201);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ message: DTO });
    expect(postMessage.mock.calls[0]!.slice(2, 6)).toEqual(["s1", "member", ID, "hi"]);
  });
  it("bad mentions shape -> 400 invalid_request, service not called", async () => {
    for (const mentions of [
      "x",
      [{ memberId: ID, start: 0 }],
      [{ memberId: "nope", start: 0, end: 3 }],
    ]) {
      const r = await post({ body: "@An", mentions });
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: { code: "invalid_request" } });
    }
    expect(postMessage).not.toHaveBeenCalled();
  });
  it("6 distinct mentions -> 422 too_many_mentions; bad range -> 422 invalid_mention; service not called", async () => {
    const ids = [1, 2, 3, 4, 5, 6].map(
      (n) => `${n}${n}${n}${n}${n}${n}${n}${n}-1111-4111-8111-111111111111`,
    );
    const many = await post({
      body: "@a @a @a @a @a @a",
      mentions: ids.map((memberId, i) => ({ memberId, start: i * 3, end: i * 3 + 2 })),
    });
    expect(many.status).toBe(422);
    expect(await many.json()).toEqual({ error: { code: "too_many_mentions" } });
    const bad = await post({ body: "hi An", mentions: [{ memberId: ID, start: 3, end: 5 }] });
    expect(bad.status).toBe(422);
    expect(await bad.json()).toEqual({ error: { code: "invalid_mention" } });
    expect(postMessage).not.toHaveBeenCalled();
  });
  it("passes the validated, sorted mentions to postMessage", async () => {
    postMessage.mockResolvedValue({ ok: true, value: DTO });
    const other = "22222222-2222-4222-8222-222222222222";
    const r = await post({
      body: "@An @Bo",
      mentions: [
        { memberId: other, start: 4, end: 7 },
        { memberId: ID, start: 0, end: 3 },
      ],
    });
    expect(r.status).toBe(201);
    expect(postMessage.mock.calls[0]![7]).toEqual([
      { memberId: ID, start: 0, end: 3 },
      { memberId: other, start: 4, end: 7 },
    ]);
  });
  it("maps the service's 422 invalid_mention", async () => {
    postMessage.mockResolvedValue({ ok: false, status: 422, code: "invalid_mention" });
    const r = await post({ body: "@An", mentions: [{ memberId: ID, start: 0, end: 3 }] });
    expect(r.status).toBe(422);
    expect(await r.json()).toEqual({ error: { code: "invalid_mention" } });
  });
  it("maps refusals; 429 carries Retry-After; never 401/403 from the handler", async () => {
    postMessage.mockResolvedValue({ ok: false, status: 404, code: "not_found" });
    expect((await post({ body: "hi" })).status).toBe(404);
    postMessage.mockResolvedValue({ ok: false, status: 422, code: "not_allowed" });
    const n = await post({ body: "hi" });
    expect(n.status).toBe(422);
    expect(await n.json()).toEqual({ error: { code: "not_allowed" } });
    postMessage.mockResolvedValue({
      ok: false,
      status: 429,
      code: "too_many_messages",
      retryAfterS: 3,
    });
    const t = await post({ body: "hi" });
    expect(t.status).toBe(429);
    expect(t.headers.get("retry-after")).toBe("3");
    expect(await t.json()).toEqual({ error: { code: "too_many_messages" } });
  });
  it("401 without a token, service not called", async () => {
    globalThis.__simapAuth = undefined;
    const r = await POST(
      new Request(`http://x/api/rooms/${ID}/chat`, {
        method: "POST",
        body: "{}",
        headers: { "content-type": "application/json" },
      }),
      { params: Promise.resolve({ id: ID }) },
    );
    expect(r.status).toBe(401);
    expect(postMessage).not.toHaveBeenCalled();
  });
  it("503 without a pool", async () => {
    getPool.mockImplementation(() => null);
    expect((await post({ body: "hi" })).status).toBe(503);
  });
  describe("mention pushes", () => {
    const BOB = "6c1d0b5f-2a4e-4d7b-8e3f-8b9c2d3e4f50";
    const withMentions = (mentions: unknown[]) => ({
      ...DTO,
      mentions,
    });
    const mention = (memberId: string) => ({ memberId, start: 0, end: 4, displayName: "Bob" });

    it("201 with a mention schedules the push after the response with the right input", async () => {
      const pool = {};
      getPool.mockImplementation(() => pool);
      postMessage.mockResolvedValue({ ok: true, value: withMentions([mention(BOB)]) });
      const res = await post({ body: "@Bob hi", mentions: [{ memberId: BOB, start: 0, end: 4 }] });
      expect(res.status).toBe(201);
      expect(after).toHaveBeenCalledTimes(1);
      expect(sendMentionPushes).not.toHaveBeenCalled();
      await after.mock.calls[0][0]();
      expect(sendMentionPushes).toHaveBeenCalledWith(
        {
          scope: expect.objectContaining({ orgId: "o1" }),
          messageId: "7",
          roomId: ID,
          authorMemberId: ID,
          senderName: "A",
          body: "@Bob hi",
          mentionedMemberIds: [BOB],
        },
        { db: pool },
      );
    });
    it("no mentions or only a self mention: after is not called", async () => {
      postMessage.mockResolvedValue({ ok: true, value: withMentions([]) });
      expect((await post({ body: "hi" })).status).toBe(201);
      postMessage.mockResolvedValue({ ok: true, value: withMentions([mention(ID)]) });
      expect((await post({ body: "hi" })).status).toBe(201);
      expect(after).not.toHaveBeenCalled();
    });
    it("a refusal does not schedule a push", async () => {
      postMessage.mockResolvedValue({ ok: false, status: 422, code: "room_disabled" });
      expect((await post({ body: "hi" })).status).toBe(422);
      expect(after).not.toHaveBeenCalled();
    });
    it("the 201 does not wait for the push, and a rejecting push does not matter", async () => {
      sendMentionPushes.mockImplementation(() => new Promise(() => {}));
      postMessage.mockResolvedValue({ ok: true, value: withMentions([mention(BOB)]) });
      expect((await post({ body: "hi" })).status).toBe(201);
      expect(sendMentionPushes).not.toHaveBeenCalled();
    });
  });
});

describe("security check (D272)", () => {
  const SITE = "0x4AAAAAAAsitekey000001";
  const SECRET = "0x4AAAAAAAsecretcanary0000000000001";
  const configure = (site: string, secret: string) => {
    vi.stubEnv("TURNSTILE_CHAT_SITE_KEY", site);
    vi.stubEnv("TURNSTILE_CHAT_SECRET", secret);
  };
  const postWith = (body: unknown, headers: Record<string, string>) =>
    POST(
      new Request(`http://x/api/rooms/${ID}/chat`, {
        method: "POST",
        body: JSON.stringify(body),
        headers: { "content-type": "application/json", ...headers },
      }),
      { params: Promise.resolve({ id: ID }) },
    );
  let sent = 0;
  const tokened = (body: unknown) =>
    postWith(body, { ...authz, "x-turnstile-token": `tok${++sent}` });
  const list = {
    roomId: ID,
    messages: [],
    hasMore: false,
    canPost: true,
    deletedIds: [],
    deletedCursor: "0",
    unread: 0,
    lastReadId: null,
  };

  it("a refused check never reaches postMessage", async () => {
    configure(SITE, SECRET);
    for (const [result, status, code] of [
      [null, 422, "chat_check_required"],
      ["failed", 422, "chat_check_failed"],
      ["unavailable", 503, "chat_check_unavailable"],
    ] as const) {
      verifyChatToken.mockResolvedValue(result);
      const r = await (result === null ? post({ body: "hi" }) : tokened({ body: "hi" }));
      expect(r.status).toBe(status);
      expect(await r.json()).toEqual({ error: { code } });
    }
    expect(postMessage).not.toHaveBeenCalled();
  });
  it("invalid body is refused before the check", async () => {
    configure(SITE, SECRET);
    expect((await tokened({ body: "   " })).status).toBe(422);
    expect((await tokened({ x: 1 })).status).toBe(400);
    expect(verifyChatToken).not.toHaveBeenCalled();
  });
  it("a passed check posts once", async () => {
    configure(SITE, SECRET);
    verifyChatToken.mockResolvedValue("ok");
    postMessage.mockResolvedValue({ ok: true, value: DTO });
    expect((await tokened({ body: "hi" })).status).toBe(201);
    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(verifyChatToken).toHaveBeenCalledWith(
      expect.objectContaining({ token: expect.stringMatching(/^tok\d+$/) }),
    );
  });
  it("muted: 422 chat_muted, no token checked or used, no post (D275)", async () => {
    configure(SITE, SECRET);
    verifyChatToken.mockResolvedValue("ok");
    postMessage.mockResolvedValue({ ok: true, value: DTO });
    const token = { ...authz, "x-turnstile-token": "muted-token" };
    isMuted.mockResolvedValue(true);
    const r = await postWith({ body: "hi" }, token);
    expect(r.status).toBe(422);
    expect(await r.json()).toEqual({ error: { code: "chat_muted" } });
    expect(verifyChatToken).not.toHaveBeenCalled();
    expect(postMessage).not.toHaveBeenCalled();
    isMuted.mockResolvedValue(false);
    expect((await postWith({ body: "hi" }, token)).status).toBe(201);
  });
  it("no 401/403 from the check, and Retry-After on its 429", async () => {
    configure(SITE, SECRET);
    verifyChatToken.mockResolvedValue("failed");
    for (let i = 0; i < 30; i++) expect((await tokened({ body: "hi" })).status).toBe(422);
    const r = await tokened({ body: "hi" });
    expect(r.status).toBe(429);
    expect(Number(r.headers.get("retry-after"))).toBeGreaterThan(0);
  });
  it("without a bearer the check does not run", async () => {
    configure(SITE, SECRET);
    // The fake verifier of this file accepts any header; here it refuses, as the real one does without a bearer.
    globalThis.__simapAuth!.deps.verifier.verify = async () => ({ ok: false, code: "missing" });
    const r = await postWith({ body: "hi" }, { "x-turnstile-token": "tok" });
    expect(r.status).toBe(401);
    expect(verifyChatToken).not.toHaveBeenCalled();
  });
  it("GET adds postCheckSiteKey in collect and enforce, omits it when off, never the secret", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    listMessages.mockResolvedValue({ ok: true, value: list });
    configure("", "");
    expect(await (await get(ID)).json()).toEqual(list);
    configure("", SECRET);
    expect(await (await get(ID)).json()).toEqual(list);
    for (const secret of ["", SECRET]) {
      configure(SITE, secret);
      const text = await (await get(ID)).text();
      expect(JSON.parse(text)).toEqual({ ...list, postCheckSiteKey: SITE });
      expect(text).not.toContain(SECRET);
    }
    vi.restoreAllMocks();
  });
});
