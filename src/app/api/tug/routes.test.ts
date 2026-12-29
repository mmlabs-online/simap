import { afterEach, describe, expect, it, vi } from "vitest";
import { getPool } from "@/server/db/pool";
import { WITH_AUTH_MARK } from "@/server/http/with-auth";
import { sendResult, startPlay } from "@/server/tug/plays";
import { readMyTug, readRoomTug } from "@/server/tug/read";
import { GET as ROOM } from "./route";
import { GET as MINE } from "./me/route";
import { POST as START } from "./plays/route";
import { POST as RESULT } from "./plays/[id]/result/route";

vi.mock("@/server/db/pool", () => ({ getPool: vi.fn() }));
vi.mock("@/server/tug/plays", () => ({ startPlay: vi.fn(), sendResult: vi.fn() }));
vi.mock("@/server/tug/read", () => ({ readRoomTug: vi.fn(), readMyTug: vi.fn() }));

const ISSUER = "https://api.mmlabs.online";
const ID = "22222222-2222-4222-8222-222222222222";
const VALUE = { serverNow: "n" };
const POOL = {};
const START_BODY = { requestId: ID, roomId: ID, x: 5, y: 5, opponent: "cat", rulesVersion: 1 };
const RESULT_BODY = { hold: false, input: [1, 2] };

const fakeAuth = () => {
  vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
  globalThis.__simapAuth = {
    issuer: ISSUER,
    deps: {
      verifier: {
        verify: async (authorization: string | null) =>
          authorization === null
            ? { ok: false as const, code: "missing" as const }
            : {
                ok: true,
                identity: {
                  sub: "s1",
                  email: "a@example.com",
                  org: "o1",
                  orgRoles: ["simap:manager"],
                },
              },
      },
      memberGate: async () => "active",
      log: () => {},
      superAdminRole: null,
      accessAudit: async () => {},
    },
  };
};

const get = (query = "", auth = true) =>
  new Request(`http://x/api/tug${query}`, {
    headers: auth ? { authorization: "Bearer t" } : {},
  });
const post = (body: unknown, auth = true) =>
  new Request("http://x/api/tug", {
    method: "POST",
    headers: { ...(auth ? { authorization: "Bearer t" } : {}), "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const none = { params: Promise.resolve({}) };
const at = (id = ID) => ({ params: Promise.resolve({ id }) });
const start = (r?: Request) => START(r ?? post(START_BODY), none);
const result = (r?: Request, id?: string) => RESULT(r ?? post(RESULT_BODY), at(id));

const ready = (answer: object = { ok: true, status: 200, value: VALUE }) => {
  fakeAuth();
  vi.mocked(getPool).mockReturnValue(POOL as never);
  vi.mocked(readMyTug).mockResolvedValue(VALUE as never);
  vi.mocked(readRoomTug).mockResolvedValue({ ok: true, value: VALUE } as never);
  vi.mocked(startPlay).mockResolvedValue(answer as never);
  vi.mocked(sendResult).mockResolvedValue(answer as never);
};

const ALL = [
  () => ROOM(get(`?roomId=${ID}`), none),
  () => MINE(get(), none),
  () => start(),
  () => result(),
];
const SERVICES = [readRoomTug, readMyTug, startPlay, sendResult];

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  globalThis.__simapAuth = undefined;
});

describe("/api/tug", () => {
  it("every handler goes through withAuth; no token is 401 before any work", async () => {
    ready();
    for (const handler of [ROOM, MINE, START, RESULT]) {
      expect((handler as unknown as Record<symbol, unknown>)[WITH_AUTH_MARK]).toBe(true);
    }
    const anonymous = [
      ROOM(get("", false), none),
      MINE(get("", false), none),
      start(post({}, false)),
      result(post({}, false)),
    ];
    for (const res of await Promise.all(anonymous)) expect(res.status).toBe(401);
    for (const s of SERVICES) expect(s).not.toHaveBeenCalled();
    expect(getPool).not.toHaveBeenCalled();
  });

  it("caller and scope come from the token; no route passes deps or `available`; no-store", async () => {
    ready();
    for (const call of ALL) {
      const res = await call();
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await res.json()).toEqual(VALUE);
    }
    const caller = expect.objectContaining({ sub: "s1", access: "member", tier: "manager" });
    const scope = expect.objectContaining({ orgId: "o1" });
    expect(vi.mocked(readRoomTug).mock.calls[0]).toEqual([POOL, scope, caller, ID]);
    expect(vi.mocked(readMyTug).mock.calls[0]).toEqual([POOL, scope, caller]);
    expect(vi.mocked(startPlay).mock.calls[0]).toEqual([POOL, scope, caller, START_BODY]);
    expect(vi.mocked(sendResult).mock.calls[0]).toEqual([POOL, scope, caller, ID, RESULT_BODY]);
  });

  it("201 for a new play, 200 for a re-send", async () => {
    for (const status of [201, 200]) {
      ready({ ok: true, status, value: VALUE });
      expect((await start()).status).toBe(status);
    }
  });

  it("each refusal keeps its status", async () => {
    for (const [status, code] of [
      [404, "not_found"],
      [409, "tug_rules_changed"],
      [409, "machine_busy"],
      [409, "play_closed"],
      [422, "opponent_locked"],
      [422, "invalid_timeline"],
      [503, "unavailable"],
    ] as const) {
      ready({ ok: false, status, code });
      for (const res of [await start(), await result()]) {
        expect(res.status, code).toBe(status);
        expect(res.headers.get("cache-control")).toBe("no-store");
        expect(await res.json()).toEqual({ error: { code } });
      }
    }
    vi.mocked(readRoomTug).mockResolvedValue({ ok: false, status: 404, code: "not_found" });
    expect((await ALL[0]!()).status).toBe(404);
  });

  it("a body over 8,192 bytes is 422 on the result and 400 on the start", async () => {
    ready();
    const big = (body: object) => post(JSON.stringify(body) + " ".repeat(8_192));
    const res = await result(big(RESULT_BODY));
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: { code: "invalid_timeline" } });
    expect((await start(big(START_BODY))).status).toBe(400);
    expect(startPlay).not.toHaveBeenCalled();
    expect(sendResult).not.toHaveBeenCalled();
  });

  it("400 for a bad body or roomId, 404 for a malformed id", async () => {
    ready();
    const bad = [
      ROOM(get("?roomId=x"), none),
      ROOM(get(), none),
      start(post({ ...START_BODY, x: -1 })),
      start(post("{")),
      result(post({ hold: "yes", input: [] })),
      result(post("{")),
    ];
    for (const res of await Promise.all(bad)) {
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: { code: "invalid_request" } });
    }
    expect((await result(undefined, "x")).status).toBe(404);
    for (const s of SERVICES) expect(s).not.toHaveBeenCalled();
  });

  it("the sixth write at once is 429; reads are not limited", async () => {
    ready();
    let release = () => {};
    const hang = new Promise<void>((resolve) => (release = resolve));
    for (const s of [startPlay, sendResult]) {
      vi.mocked(s).mockImplementation(async () => {
        await hang;
        return { ok: true, status: 200, value: VALUE } as never;
      });
    }
    // One member's one budget over both writes: 1 runs, 4 wait, the sixth is refused.
    const sent = [start(), result(), start(), result(), start(), result()];
    const refused = await Promise.race(sent);
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).toBe("1");
    expect(refused.headers.get("cache-control")).toBe("no-store");
    expect(await refused.json()).toEqual({ error: { code: "too_many_tug_requests" } });
    expect((await ALL[1]!()).status).toBe(200);
    release();
    const statuses = (await Promise.all(sent)).map((r) => r.status);
    expect(statuses.sort()).toEqual([200, 200, 200, 200, 200, 429]);
  });

  it("503 unavailable without a pool", async () => {
    ready();
    vi.mocked(getPool).mockReturnValue(null);
    for (const call of ALL) expect((await call()).status).toBe(503);
  });
});
