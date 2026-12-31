import { fromAvatarLook } from "@/lib/sprites/character";
import { derivedChoice, lookFromChoice } from "@/lib/sprites/pixel-look";
import { describe, expect, it } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { createChatApi } from "./chat-api";

type Call = [string, RequestInit | undefined];

function fake(respond: () => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetcher = (async (path: string, init?: RequestInit) => {
    calls.push([path, init]);
    return respond();
  }) as unknown as ApiFetch;
  return { api: createChatApi(fetcher), calls };
}
const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const list = {
  roomId: "r1",
  messages: [],
  hasMore: false,
  canPost: true,
  deletedIds: [],
  deletedCursor: "0",
  unread: 0,
  lastReadId: null,
};

describe("chat-api", () => {
  it("list builds the query strings with an encoded room id", async () => {
    const a = fake(() => jsonRes(list));
    await a.api.list("r/1");
    await a.api.list("r1", { after: "12", deletedAfter: "3" });
    await a.api.list("r1", { before: "9" });
    expect(a.calls.map((c) => c[0])).toEqual([
      "/api/rooms/r%2F1/chat",
      "/api/rooms/r1/chat?after=12&deletedAfter=3",
      "/api/rooms/r1/chat?before=9",
    ]);
    expect(a.calls[0][1]?.method).toBe("GET");
  });
  it("list passes limit", async () => {
    const a = fake(() => jsonRes(list));
    await a.api.list("r1", { limit: 1 });
    expect(a.calls[0][0]).toBe("/api/rooms/r1/chat?limit=1");
  });

  it("list parses an ok body; a malformed body gives internal", async () => {
    expect(await fake(() => jsonRes(list)).api.list("r1")).toEqual({ ok: true, value: list });
    expect(await fake(() => jsonRes({ roomId: "r1" })).api.list("r1")).toEqual({
      ok: false,
      code: "internal",
    });
    expect(await fake(() => new Response("nope", { status: 200 })).api.list("r1")).toEqual({
      ok: false,
      code: "internal",
    });
  });
  it("an HTTP error returns the body code, a network error unavailable, an access error its code", async () => {
    expect(await fake(() => jsonRes({ error: { code: "not_found" } }, 404)).api.list("r1")).toEqual(
      { ok: false, code: "not_found" },
    );
    expect(await fake(() => new Response("x", { status: 500 })).api.list("r1")).toEqual({
      ok: false,
      code: "internal",
    });
    const net = createChatApi((async () =>
      Promise.reject(new TypeError("x"))) as unknown as ApiFetch);
    expect(await net.list("r1")).toEqual({ ok: false, code: "unavailable" });
    const acc = createChatApi((async () =>
      Promise.reject(new ApiAccessError("forbidden"))) as unknown as ApiFetch);
    expect(await acc.list("r1")).toEqual({ ok: false, code: "forbidden" });
    const out = createChatApi((async () =>
      Promise.reject(new ApiAccessError("signed_out"))) as unknown as ApiFetch);
    expect(await out.list("r1")).toEqual({ ok: false, code: "unauthenticated" });
  });
  it("markRead POSTs {lastReadId}", async () => {
    const a = fake(() => jsonRes({ lastReadId: "5", unread: 0 }));
    expect(await a.api.markRead("r1", "5")).toEqual({
      ok: true,
      value: { lastReadId: "5", unread: 0 },
    });
    expect(a.calls[0][0]).toBe("/api/rooms/r1/chat/read");
    expect(a.calls[0][1]?.method).toBe("POST");
    expect(JSON.parse(String(a.calls[0][1]?.body))).toEqual({ lastReadId: "5" });
  });
  it("me reads member.id and access; a null member gives a null id", async () => {
    expect(await fake(() => jsonRes({ access: "member", member: { id: "m1" } })).api.me()).toEqual({
      ok: true,
      value: { memberId: "m1", access: "member" },
    });
    expect(await fake(() => jsonRes({ access: "super_admin", member: null })).api.me()).toEqual({
      ok: true,
      value: { memberId: null, access: "super_admin" },
    });
    expect(await fake(() => jsonRes({ member: null })).api.me()).toEqual({
      ok: false,
      code: "internal",
    });
  });
  const stored = { id: "9", author: { memberId: "m1" }, deleted: false, body: "hi" };
  it("post sends the raw draft once and parses the message", async () => {
    const a = fake(() => jsonRes({ message: stored }, 201));
    const r = await a.api.post("r/1", "  hi\r\n");
    expect(r).toEqual({ ok: true, value: { message: stored } });
    expect(a.calls).toHaveLength(1);
    expect(a.calls[0][0]).toBe("/api/rooms/r%2F1/chat");
    expect(a.calls[0][1]?.method).toBe("POST");
    expect(new Headers(a.calls[0][1]?.headers).get("content-type")).toBe("application/json");
    expect(JSON.parse(String(a.calls[0][1]?.body))).toEqual({ body: "  hi\r\n" });
  });
  it("post sends { body } without mentions and { body, mentions } with them", async () => {
    const a = fake(() => jsonRes({ message: stored }, 201));
    const m = [{ memberId: "11111111-1111-4111-8111-111111111111", start: 0, end: 3 }];
    await a.api.post("r1", "@An", []);
    await a.api.post("r1", "@An", m);
    expect(JSON.parse(String(a.calls[0][1]?.body))).toEqual({ body: "@An" });
    expect(JSON.parse(String(a.calls[1][1]?.body))).toEqual({ body: "@An", mentions: m });
  });
  it("mentionable encodes q and rejects a bad shape as internal", async () => {
    const m = {
      id: "m1",
      displayName: "Đỗ",
      character: fromAvatarLook(lookFromChoice(derivedChoice("t"))),
      hasPhoto: false,
      photoVersion: 0,
    };
    const a = fake(() => jsonRes({ members: [m] }));
    expect(await a.api.mentionable("Đỗ a")).toEqual({ ok: true, value: [m] });
    await a.api.mentionable("");
    expect(a.calls.map((c) => c[0])).toEqual([
      `/api/chat/mentionable?q=${encodeURIComponent("Đỗ a")}`,
      "/api/chat/mentionable",
    ]);
    const bad = fake(() => jsonRes({ members: [{ id: 1 }] }));
    expect(await bad.api.mentionable("a")).toEqual({ ok: false, code: "internal" });
    const none = fake(() => jsonRes({}));
    expect(await none.api.mentionable("a")).toEqual({ ok: false, code: "internal" });
  });
  it("post failures: malformed, 422, 429 with and without Retry-After, network", async () => {
    const run = async (respond: () => Response | Promise<Response>) => {
      const a = fake(respond);
      const r = await a.api.post("r1", "x");
      expect(a.calls).toHaveLength(1);
      return r;
    };
    expect(await run(() => jsonRes({ message: {} }, 201))).toEqual({ ok: false, code: "internal" });
    expect(await run(() => jsonRes({ error: { code: "invalid_message" } }, 422))).toEqual({
      ok: false,
      code: "invalid_message",
    });
    const tooMany = { error: { code: "too_many_messages" } };
    expect(
      await run(
        () =>
          new Response(JSON.stringify(tooMany), { status: 429, headers: { "retry-after": "7" } }),
      ),
    ).toEqual({ ok: false, code: "too_many_messages", retryAfterS: 7 });
    expect(await run(() => jsonRes(tooMany, 429))).toEqual({
      ok: false,
      code: "too_many_messages",
      retryAfterS: 5,
    });
    expect(
      await run(() => {
        throw new Error("down");
      }),
    ).toEqual({ ok: false, code: "unavailable" });
  });
  it("remove DELETEs with both ids encoded and parses the message", async () => {
    const a = fake(() => jsonRes({ message: { ...stored, deleted: true, body: null } }));
    const r = await a.api.remove("r1", "9/9");
    expect(r.ok).toBe(true);
    expect(a.calls[0][0]).toBe("/api/rooms/r1/chat/9%2F9");
    expect(a.calls[0][1]?.method).toBe("DELETE");
    expect(
      await fake(() => jsonRes({ error: { code: "not_allowed" } }, 422)).api.remove("r1", "9"),
    ).toEqual({ ok: false, code: "not_allowed" });
    expect(
      await fake(() => jsonRes({ error: { code: "not_found" } }, 404)).api.remove("r1", "9"),
    ).toEqual({ ok: false, code: "not_found" });
  });

  it("postImage sends the raw bytes with the mime type and request id", async () => {
    const msg = { id: "5" };
    const a = fake(() => jsonRes({ message: msg }, 201));
    const bytes = new Uint8Array([1, 2, 3]);
    const r = await a.api.postImage("r/1", bytes, "image/png", "req-1");
    expect(r).toEqual({ ok: true, value: { message: msg } });
    expect(a.calls[0][0]).toBe("/api/rooms/r%2F1/chat/images?requestId=req-1");
    expect(a.calls[0][1]?.method).toBe("POST");
    expect(a.calls[0][1]?.headers).toEqual({ "content-type": "image/png" });
    expect(a.calls[0][1]?.body).toBe(bytes);
    expect(
      (await fake(() => jsonRes({ message: msg }, 200)).api.postImage("r", bytes, "image/png", "x"))
        .ok,
    ).toBe(true);
  });
  it("postImage returns a 429 retryAfterS and a 409 code", async () => {
    const limited = () =>
      new Response(JSON.stringify({ error: { code: "too_many_messages" } }), {
        status: 429,
        headers: { "retry-after": "2" },
      });
    expect(await fake(limited).api.postImage("r", new Uint8Array(), "image/png", "x")).toEqual({
      ok: false,
      code: "too_many_messages",
      retryAfterS: 2,
    });
    const full = () => jsonRes({ error: { code: "chat_images_full" } }, 409);
    expect(await fake(full).api.postImage("r", new Uint8Array(), "image/png", "x")).toEqual({
      ok: false,
      code: "chat_images_full",
    });
  });
  it("image returns a PNG or JPEG blob, else null", async () => {
    const png = () =>
      new Response(new Uint8Array([1]), { headers: { "content-type": "image/png" } });
    const a = fake(png);
    const blob = await a.api.image("r1", "7");
    expect(blob?.type).toBe("image/png");
    expect(a.calls[0][0]).toBe("/api/rooms/r1/chat/images/7");
    expect(a.calls[0][1]?.method).toBe("GET");
    expect(await fake(() => jsonRes({}, 404)).api.image("r1", "7")).toBeNull();
    expect(
      await fake(() => new Response("x", { headers: { "content-type": "text/html" } })).api.image(
        "r1",
        "7",
      ),
    ).toBeNull();
    const boom = {
      api: createChatApi((async () => {
        throw new Error("x");
      }) as unknown as ApiFetch),
    };
    expect(await boom.api.image("r1", "7")).toBeNull();
  });
  it("post and postImage send X-Turnstile-Token only when there is a token", async () => {
    const a = fake(() => jsonRes({ message: { id: "1" } }, 201));
    await a.api.post("r1", "hi", [], "tok");
    await a.api.postImage("r1", new Uint8Array(), "image/png", "x", "tok");
    await a.api.post("r1", "hi");
    await a.api.postImage("r1", new Uint8Array(), "image/png", "x", null);
    expect(a.calls.map((c) => new Headers(c[1]!.headers).get("x-turnstile-token"))).toEqual([
      "tok",
      "tok",
      null,
      null,
    ]);
  });
  it("the token is never in the URL", async () => {
    const a = fake(() => jsonRes({ message: { id: "1" } }, 201));
    await a.api.post("r1", "hi", [], "tok-canary");
    await a.api.postImage("r1", new Uint8Array(), "image/png", "x", "tok-canary");
    expect(a.calls.map((c) => c[0]).join()).not.toContain("tok-canary");
  });
});

describe("chat-api mute votes (PRE-08)", () => {
  const mute = { votes: [], muted: [], mine: null };

  it("sends both calls to encoded paths and parses mute", async () => {
    const a = fake(() => jsonRes({ mute }));
    expect(await a.api.startMuteVote("r/1", "7")).toEqual({ ok: true, value: { mute } });
    expect(await a.api.agreeMuteVote("r/1", "v/2")).toEqual({ ok: true, value: { mute } });
    expect(a.calls.map((c) => [c[0], c[1]?.method, c[1]?.body])).toEqual([
      ["/api/rooms/r%2F1/chat/mute-votes", "POST", '{"messageId":"7"}'],
      ["/api/rooms/r%2F1/chat/mute-votes/v%2F2/agree", "POST", undefined],
    ]);
  });

  it("a malformed body gives internal", async () => {
    for (const body of [{}, { mute: { votes: [] } }, { mute: { votes: [], muted: [] } }]) {
      expect(await fake(() => jsonRes(body)).api.startMuteVote("r1", "1")).toEqual({
        ok: false,
        code: "internal",
      });
    }
  });

  it("a 429 carries the wait", async () => {
    const res = () =>
      new Response(JSON.stringify({ error: { code: "too_many_mute_requests" } }), {
        status: 429,
        headers: { "retry-after": "3" },
      });
    expect(await fake(res).api.agreeMuteVote("r1", "v1")).toEqual({
      ok: false,
      code: "too_many_mute_requests",
      retryAfterS: 3,
    });
  });
});

describe("chat-api declineMuteVote (D277)", () => {
  const mute = { votes: [], muted: [], mine: null };

  it("sends the call to an encoded path and parses mute", async () => {
    const a = fake(() => jsonRes({ mute }));
    expect(await a.api.declineMuteVote("r/1", "v/2")).toEqual({ ok: true, value: { mute } });
    expect([a.calls[0]![0], a.calls[0]![1]?.method, a.calls[0]![1]?.body]).toEqual([
      "/api/rooms/r%2F1/chat/mute-votes/v%2F2/decline",
      "POST",
      undefined,
    ]);
  });

  it("passes a refusal on", async () => {
    const res = () =>
      new Response(JSON.stringify({ error: { code: "mute_vote_closed" } }), { status: 409 });
    expect(await fake(res).api.declineMuteVote("r1", "v1")).toEqual({
      ok: false,
      code: "mute_vote_closed",
    });
  });
});

describe("chat-api endMute (SIM-309.2)", () => {
  it("sends DELETE to the encoded id and parses `ended`", async () => {
    const a = fake(() => jsonRes({ ended: false }));
    expect(await a.api.endMute("m/1")).toEqual({ ok: true, value: { ended: false } });
    expect([a.calls[0]![0], a.calls[0]![1]?.method]).toEqual(["/api/chat/mutes/m%2F1", "DELETE"]);
  });

  it("a malformed body gives internal", async () => {
    expect(await fake(() => jsonRes({ ended: "yes" })).api.endMute("m1")).toEqual({
      ok: false,
      code: "internal",
    });
  });
});
