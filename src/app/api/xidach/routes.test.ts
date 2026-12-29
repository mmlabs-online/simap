import { afterEach, describe, expect, it, vi } from "vitest";
import { getPool } from "@/server/db/pool";
import { WITH_AUTH_MARK } from "@/server/http/with-auth";
import { dealRound, drawRound, standRound } from "@/server/xidach/actions";
import { readMyXidach, readRoomXidach } from "@/server/xidach/read";
import { cancelRound, openRound, placeBet } from "@/server/xidach/rounds";
import { settleXidachQuietly } from "@/server/xidach/settle";
import { GET as ROOM } from "./route";
import { GET as MINE } from "./me/route";
import { POST as OPEN } from "./rounds/route";
import { POST as BET } from "./rounds/[id]/bets/route";
import { POST as CANCEL } from "./rounds/[id]/cancel/route";
import { POST as DEAL } from "./rounds/[id]/deal/route";
import { POST as DRAW } from "./rounds/[id]/draw/route";
import { POST as STAND } from "./rounds/[id]/stand/route";

vi.mock("@/server/db/pool", () => ({ getPool: vi.fn() }));
vi.mock("@/server/xidach/rounds", () => ({
  openRound: vi.fn(),
  placeBet: vi.fn(),
  cancelRound: vi.fn(),
}));
vi.mock("@/server/xidach/actions", () => ({
  dealRound: vi.fn(),
  drawRound: vi.fn(),
  standRound: vi.fn(),
}));
vi.mock("@/server/xidach/read", () => ({ readRoomXidach: vi.fn(), readMyXidach: vi.fn() }));
vi.mock("@/server/xidach/settle", () => ({ settleXidachQuietly: vi.fn() }));

const ISSUER = "https://api.mmlabs.online";
const ID = "22222222-2222-4222-8222-222222222222";
const REQ = "33333333-3333-4333-8333-333333333333";
const VALUE = { serverNow: "n", round: { id: ID } };
const POOL = {};
const OPEN_BODY = { requestId: REQ, roomId: ID, minBet: 1, maxBet: 10, bank: 100 };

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
  new Request(`http://x/api/xidach${query}`, {
    headers: auth ? { authorization: "Bearer t" } : {},
  });
const post = (body?: unknown, auth = true) =>
  new Request("http://x/api/xidach", {
    method: "POST",
    headers: { ...(auth ? { authorization: "Bearer t" } : {}), "content-type": "application/json" },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });
const none = { params: Promise.resolve({}) };
const at = (id = ID) => ({ params: Promise.resolve({ id }) });

type Route = {
  name: string;
  handler: unknown;
  service: (...a: never[]) => unknown;
  wait?: object;
  call: (request?: Request, id?: string) => Promise<Response>;
};
const ROUTES: Route[] = [
  {
    name: "room",
    handler: ROOM,
    service: readRoomXidach,
    call: (r) => ROOM(r ?? get(`?roomId=${ID}`), none),
  },
  { name: "me", handler: MINE, service: readMyXidach, call: (r) => MINE(r ?? get(), none) },
  {
    name: "open",
    handler: OPEN,
    service: openRound,
    wait: { sub: "s1", roomId: ID },
    call: (r) => OPEN(r ?? post(OPEN_BODY), none),
  },
  {
    name: "bet",
    handler: BET,
    service: placeBet,
    wait: { sub: "s1", roundId: ID },
    call: (r, id) => BET(r ?? post({ requestId: REQ, bet: 5 }), at(id)),
  },
  {
    name: "cancel",
    handler: CANCEL,
    service: cancelRound,
    wait: { sub: "s1" },
    call: (r, id) => CANCEL(r ?? post(), at(id)),
  },
  {
    name: "deal",
    handler: DEAL,
    service: dealRound,
    wait: { sub: "s1", roundId: ID },
    call: (r, id) => DEAL(r ?? post(), at(id)),
  },
  {
    name: "draw",
    handler: DRAW,
    service: drawRound,
    wait: { sub: "s1", roundId: ID },
    call: (r, id) => DRAW(r ?? post({ cardCount: 2 }), at(id)),
  },
  {
    name: "stand",
    handler: STAND,
    service: standRound,
    wait: { sub: "s1", roundId: ID },
    call: (r, id) => STAND(r ?? post(), at(id)),
  },
];
const WRITES = ROUTES.slice(2);
const service = (r: Route) => vi.mocked(r.service as (...a: unknown[]) => unknown);
const ready = (order: string[] = [], result: unknown = { ok: true, status: 200, value: VALUE }) => {
  fakeAuth();
  vi.mocked(getPool).mockReturnValue(POOL as never);
  vi.mocked(settleXidachQuietly).mockImplementation(async () => void order.push("settle"));
  for (const r of ROUTES) {
    service(r).mockImplementation(async () => {
      order.push("service");
      if (r.name === "me") return VALUE;
      if (r.name === "room") return { ok: true, value: VALUE };
      return result;
    });
  }
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  globalThis.__simapAuth = undefined;
});

describe("/api/xidach", () => {
  it("every handler goes through withAuth; no token is 401 before any work", async () => {
    ready();
    for (const r of ROUTES) {
      expect((r.handler as Record<symbol, unknown>)[WITH_AUTH_MARK], r.name).toBe(true);
    }
    for (const r of ROUTES) {
      const anonymous = r.name === "room" || r.name === "me" ? get("", false) : post({}, false);
      expect((await r.call(anonymous)).status, r.name).toBe(401);
    }
    for (const r of ROUTES) expect(service(r)).not.toHaveBeenCalled();
    expect(settleXidachQuietly).not.toHaveBeenCalled();
  });

  it("the resolver runs before the service with its wait argument; no-store", async () => {
    for (const r of ROUTES) {
      const order: string[] = [];
      ready(order);
      const res = await r.call();
      expect(res.status, r.name).toBe(200);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await res.json()).toEqual(VALUE);
      expect(order, r.name).toEqual(["settle", "service"]);
      expect(vi.mocked(settleXidachQuietly).mock.lastCall![2], r.name).toEqual(r.wait);
    }
  });

  it("caller and scope come from the token; no route passes deps or `available`", async () => {
    ready();
    for (const r of ROUTES) await r.call();
    const caller = expect.objectContaining({ sub: "s1", access: "member", tier: "manager" });
    const scope = expect.objectContaining({ orgId: "o1" });
    for (const r of ROUTES) {
      expect(service(r).mock.calls[0]!.slice(0, 3), r.name).toEqual([POOL, scope, caller]);
    }
    expect(service(ROUTES[0]!).mock.calls[0]!.slice(3)).toEqual([ID]);
    expect(service(ROUTES[1]!).mock.calls[0]!.slice(3)).toEqual([]);
    expect(vi.mocked(openRound).mock.calls[0]!.slice(3)).toEqual([OPEN_BODY]);
    expect(vi.mocked(placeBet).mock.calls[0]!.slice(3)).toEqual([ID, { requestId: REQ, bet: 5 }]);
    expect(vi.mocked(cancelRound).mock.calls[0]!.slice(3)).toEqual([ID]);
    expect(vi.mocked(dealRound).mock.calls[0]!.slice(3)).toEqual([ID]);
    expect(vi.mocked(drawRound).mock.calls[0]!.slice(3)).toEqual([ID, { cardCount: 2 }]);
    expect(vi.mocked(standRound).mock.calls[0]!.slice(3)).toEqual([ID]);
  });

  it("201 for a new round or bet, 200 for a re-send", async () => {
    for (const status of [201, 200]) {
      ready([], { ok: true, status, value: VALUE });
      for (const r of WRITES.slice(0, 2)) expect((await r.call()).status).toBe(status);
    }
  });

  it("refusals keep their status; bank_limit carries cap", async () => {
    for (const [refusal, body] of [
      [
        { status: 422, code: "bank_limit", cap: 20 },
        { code: "bank_limit", cap: 20 },
      ],
      [
        { status: 422, code: "bank_limit", cap: 0 },
        { code: "bank_limit", cap: 0 },
      ],
      [{ status: 409, code: "xidach_off" }, { code: "xidach_off" }],
      [{ status: 404, code: "not_found" }, { code: "not_found" }],
    ] as const) {
      ready([], { ok: false, ...refusal });
      for (const r of WRITES) {
        const res = await r.call();
        expect(res.status, r.name).toBe(refusal.status);
        expect(res.headers.get("cache-control")).toBe("no-store");
        expect(await res.json()).toEqual({ error: body });
      }
    }
    vi.mocked(readRoomXidach).mockResolvedValue({ ok: false, status: 404, code: "not_found" });
    expect((await ROUTES[0]!.call()).status).toBe(404);
  });

  it("a lock given up on is 503 unavailable with Retry-After", async () => {
    ready([], { ok: false, status: 503, code: "unavailable" });
    for (const r of WRITES.slice(1)) {
      const res = await r.call();
      expect([res.status, res.headers.get("retry-after")], r.name).toEqual([503, "1"]);
      expect(await res.json()).toEqual({ error: { code: "unavailable" } });
    }
  });

  it("too many rounds is 429 with Retry-After", async () => {
    ready([], { ok: false, status: 429, code: "too_many_rounds", retryAfterS: 240 });
    const res = await WRITES[0]!.call();
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("240");
    expect(await res.json()).toEqual({ error: { code: "too_many_rounds" } });
  });

  it("over the in-flight cap is 429 before any work; reads are not limited", async () => {
    ready();
    let release = () => {};
    const hang = new Promise<void>((resolve) => (release = resolve));
    for (const r of WRITES) {
      service(r).mockImplementation(async () => {
        await hang;
        return { ok: true, status: 200, value: VALUE };
      });
    }
    // One member's one budget over all writes: 1 runs, 4 wait, the sixth is refused.
    const sent = WRITES.map((r) => r.call());
    const refused = await Promise.race(sent);
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).toBe("1");
    expect(refused.headers.get("cache-control")).toBe("no-store");
    expect(await refused.json()).toEqual({ error: { code: "too_many_xidach_requests" } });
    expect(settleXidachQuietly).toHaveBeenCalledTimes(1);
    expect(WRITES.reduce((n, r) => n + service(r).mock.calls.length, 0)).toBe(1);
    expect((await ROUTES[1]!.call()).status).toBe(200);
    release();
    const statuses = (await Promise.all(sent)).map((r) => r.status);
    expect(statuses.sort()).toEqual([200, 200, 200, 200, 200, 429]);
  });

  it("400 for a bad body or roomId, 404 for a malformed id, before the resolver", async () => {
    ready();
    const bad = [
      ROOM(get("?roomId=x"), none),
      ROOM(get(), none),
      OPEN(post({ ...OPEN_BODY, bank: -1 }), none),
      OPEN(post("{"), none),
      BET(post({ requestId: REQ }), at()),
      BET(post("{"), at()),
      DRAW(post({ cardCount: 6 }), at()),
      DRAW(post({ cardCount: 2, deck: [] }), at()),
      DRAW(post("{"), at()),
    ];
    for (const res of await Promise.all(bad)) {
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: { code: "invalid_request" } });
    }
    for (const r of WRITES.slice(1)) expect((await r.call(undefined, "x")).status).toBe(404);
    for (const r of ROUTES) expect(service(r)).not.toHaveBeenCalled();
    expect(settleXidachQuietly).not.toHaveBeenCalled();
  });

  it("503 unavailable without a pool", async () => {
    ready();
    vi.mocked(getPool).mockReturnValue(null);
    for (const r of ROUTES) expect((await r.call()).status, r.name).toBe(503);
  });
});
