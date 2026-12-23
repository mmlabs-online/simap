import { afterEach, describe, expect, it, vi } from "vitest";
import { getPool } from "@/server/db/pool";
import { WITH_AUTH_MARK } from "@/server/http/with-auth";
import { acceptChallenge, cancelChallenge, openChallenge } from "@/server/pet-battle/challenge";
import { chooseMove, giveUpMatch } from "@/server/pet-battle/play";
import { readMyBattle, readOwnMatch, readRoomBattle } from "@/server/pet-battle/read";
import { settleBattlesQuietly } from "@/server/pet-battle/settle";
import { GET as ROOM, POST as OPEN } from "./route";
import { GET as MINE } from "./me/route";
import { GET as ONE } from "./[id]/route";
import { POST as ACCEPT } from "./[id]/accept/route";
import { POST as CANCEL } from "./[id]/cancel/route";
import { POST as GIVE_UP } from "./[id]/give-up/route";
import { POST as MOVE } from "./[id]/moves/route";

vi.mock("@/server/db/pool", () => ({ getPool: vi.fn() }));
vi.mock("@/server/pet-battle/challenge", () => ({
  openChallenge: vi.fn(),
  cancelChallenge: vi.fn(),
  acceptChallenge: vi.fn(),
}));
vi.mock("@/server/pet-battle/play", () => ({ chooseMove: vi.fn(), giveUpMatch: vi.fn() }));
vi.mock("@/server/pet-battle/read", () => ({
  readRoomBattle: vi.fn(),
  readMyBattle: vi.fn(),
  readOwnMatch: vi.fn(),
}));
vi.mock("@/server/pet-battle/settle", () => ({ settleBattlesQuietly: vi.fn() }));

const ISSUER = "https://api.mmlabs.online";
const ID = "22222222-2222-4222-8222-222222222222";
const REQ = "33333333-3333-4333-8333-333333333333";
const VALUE = { serverNow: "n", battle: { id: ID } };
const POOL = {};

const fakeAuth = (orgRoles = ["simap:manager"]) => {
  vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
  globalThis.__simapAuth = {
    issuer: ISSUER,
    deps: {
      verifier: {
        verify: async (authorization: string | null) =>
          authorization === null
            ? { ok: false as const, code: "missing" as const }
            : { ok: true, identity: { sub: "s1", email: "a@example.com", org: "o1", orgRoles } },
      },
      memberGate: async () => "active",
      log: () => {},
      superAdminRole: null,
      accessAudit: async () => {},
    },
  };
};

const req = (body?: unknown, query = "", auth = true) =>
  new Request(`http://x/api/pet-battles${query}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { ...(auth ? { authorization: "Bearer t" } : {}), "content-type": "application/json" },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });
const post = (body?: unknown, auth = true) =>
  new Request("http://x/api/pet-battles", {
    method: "POST",
    headers: { ...(auth ? { authorization: "Bearer t" } : {}), "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const none = { params: Promise.resolve({}) };
const at = (id = ID) => ({ params: Promise.resolve({ id }) });

type Handler = (request?: Request, id?: string) => Promise<Response>;
type Route = {
  name: string;
  handler: unknown;
  service: (...a: never[]) => unknown;
  /** What the sweep queues on; undefined = it skips every locked match. */
  wait?: object;
  call: Handler;
};
const ROUTES: Route[] = [
  {
    name: "room",
    handler: ROOM,
    service: readRoomBattle,
    call: (r) => ROOM(r ?? req(undefined, `?roomId=${ID}`), none),
  },
  {
    name: "open",
    handler: OPEN,
    service: openChallenge,
    wait: { sub: "s1", roomId: ID },
    call: (r) => OPEN(r ?? post({ requestId: REQ, roomId: ID, stake: 5 }), none),
  },
  {
    name: "me",
    handler: MINE,
    service: readMyBattle,
    call: (r) => MINE(r ?? req(), none),
  },
  {
    name: "one",
    handler: ONE,
    service: readOwnMatch,
    call: (r, id) => ONE(r ?? req(), at(id)),
  },
  {
    name: "cancel",
    handler: CANCEL,
    service: cancelChallenge,
    call: (r, id) => CANCEL(r ?? post(), at(id)),
  },
  {
    name: "accept",
    handler: ACCEPT,
    service: acceptChallenge,
    wait: { sub: "s1", matchId: ID },
    call: (r, id) => ACCEPT(r ?? post({ requestId: REQ }), at(id)),
  },
  {
    name: "moves",
    handler: MOVE,
    service: chooseMove,
    call: (r, id) => MOVE(r ?? post({ round: 2, move: "guard" }), at(id)),
  },
  {
    name: "give-up",
    handler: GIVE_UP,
    service: giveUpMatch,
    call: (r, id) => GIVE_UP(r ?? post(), at(id)),
  },
];
const service = (r: Route) => vi.mocked(r.service as (...a: unknown[]) => unknown);
const ready = (order: string[] = [], result: unknown = { ok: true, status: 200, value: VALUE }) => {
  fakeAuth();
  vi.mocked(getPool).mockReturnValue(POOL as never);
  vi.mocked(settleBattlesQuietly).mockImplementation(async () => void order.push("settle"));
  for (const r of ROUTES) {
    service(r).mockImplementation(async () => {
      order.push("service");
      return r.name === "me" ? VALUE : result;
    });
  }
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  globalThis.__simapAuth = undefined;
});

describe("/api/pet-battles", () => {
  it("every handler goes through withAuth; no token is 401 before any work", async () => {
    ready();
    for (const r of ROUTES) {
      expect((r.handler as Record<symbol, unknown>)[WITH_AUTH_MARK], r.name).toBe(true);
    }
    const anonymous = new Request(`http://x/api/pet-battles?roomId=${ID}`);
    for (const r of ROUTES) expect((await r.call(anonymous)).status, r.name).toBe(401);
    for (const r of ROUTES) expect(service(r)).not.toHaveBeenCalled();
    expect(settleBattlesQuietly).not.toHaveBeenCalled();
  });

  it("every battle route settles first; only open and accept queue on a match; no-store", async () => {
    for (const r of ROUTES) {
      const order: string[] = [];
      ready(order);
      const res = await r.call();
      expect(res.status, r.name).toBe(200);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await res.json()).toEqual(VALUE);
      expect(order, r.name).toEqual(["settle", "service"]);
      expect(vi.mocked(settleBattlesQuietly).mock.lastCall![2], r.name).toEqual(r.wait);
    }
  });

  it("scope, sub, access and tier come from the token", async () => {
    ready();
    for (const r of ROUTES) await r.call();
    const caller = expect.objectContaining({ sub: "s1", access: "member", tier: "manager" });
    const scope = expect.objectContaining({ orgId: "o1" });
    for (const r of ROUTES) {
      expect(service(r).mock.calls[0]!.slice(0, 3), r.name).toEqual([POOL, scope, caller]);
    }
    expect(service(ROUTES[0]!).mock.calls[0]![3]).toBe(ID);
    expect(service(ROUTES[1]!).mock.calls[0]![3]).toEqual({
      requestId: REQ,
      roomId: ID,
      stake: 5,
    });
    expect(vi.mocked(acceptChallenge).mock.calls[0]!.slice(3)).toEqual([ID, REQ]);
    expect(vi.mocked(chooseMove).mock.calls[0]!.slice(3)).toEqual([
      ID,
      { round: 2, move: "guard" },
    ]);
  });

  it("201 for a new challenge or acceptance, 200 for a replay", async () => {
    for (const status of [201, 200]) {
      ready([], { ok: true, status, value: VALUE });
      for (const r of [ROUTES[1]!, ROUTES[5]!]) expect((await r.call()).status).toBe(status);
    }
  });

  it("refusals keep their status; the stake ones carry cap or remaining", async () => {
    for (const [refusal, body] of [
      [
        { status: 422, code: "stake_limit", cap: 20 },
        { code: "stake_limit", cap: 20 },
      ],
      [
        { status: 422, code: "daily_stake_limit", remaining: 3 },
        { code: "daily_stake_limit", remaining: 3 },
      ],
      [{ status: 409, code: "battles_off" }, { code: "battles_off" }],
      [{ status: 422, code: "not_allowed" }, { code: "not_allowed" }],
      [{ status: 404, code: "not_found" }, { code: "not_found" }],
    ] as const) {
      ready([], { ok: false, ...refusal });
      // `me` never refuses and the room read only answers 404.
      for (const r of ROUTES.filter((x) => x.name !== "me" && x.name !== "room")) {
        const res = await r.call();
        expect(res.status, r.name).toBe(refusal.status);
        expect(await res.json()).toEqual({ error: body });
      }
    }
  });

  it("a limited opening is 429 with Retry-After", async () => {
    ready([], { ok: false, status: 429, code: "too_many_challenges", retryAfterS: 240 });
    const res = await ROUTES[1]!.call();
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("240");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ error: { code: "too_many_challenges" } });
  });

  it("over the in-flight cap is 429 before any work", async () => {
    ready();
    let release = () => {};
    const hang = new Promise<void>((resolve) => (release = resolve));
    const writes = ROUTES.filter((r) =>
      ["open", "cancel", "accept", "moves", "give-up"].includes(r.name),
    );
    for (const r of writes) {
      service(r).mockImplementation(async () => {
        await hang;
        return { ok: true, status: 200, value: VALUE };
      });
    }
    // One member's one budget over all five writes: 1 runs, 4 wait, the sixth is refused.
    const sent = [...writes, writes[0]!].map((r) => r.call());
    const refused = await Promise.race(sent);
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).toBe("1");
    expect(refused.headers.get("cache-control")).toBe("no-store");
    expect(await refused.json()).toEqual({ error: { code: "too_many_battle_requests" } });
    expect(settleBattlesQuietly).toHaveBeenCalledTimes(1);
    expect(writes.reduce((n, r) => n + service(r).mock.calls.length, 0)).toBe(1);
    release();
    const statuses = (await Promise.all(sent)).map((r) => r.status);
    expect(statuses.sort()).toEqual([200, 200, 200, 200, 200, 429]);
  });

  it("400 for a bad body or roomId, 404 for a malformed id, before settling", async () => {
    ready();
    const bad = [
      ROOM(req(undefined, "?roomId=x"), none),
      ROOM(req(), none),
      OPEN(post({ requestId: REQ, roomId: ID, stake: 0 }), none),
      OPEN(req("{"), none),
      ACCEPT(post({}), at()),
      MOVE(post({ round: 11, move: "guard" }), at()),
    ];
    for (const res of await Promise.all(bad)) {
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: { code: "invalid_request" } });
    }
    for (const r of ROUTES.slice(3)) expect((await r.call(undefined, "x")).status).toBe(404);
    for (const r of ROUTES) expect(service(r)).not.toHaveBeenCalled();
    expect(settleBattlesQuietly).not.toHaveBeenCalled();
  });

  it("503 unavailable without a pool", async () => {
    ready();
    vi.mocked(getPool).mockReturnValue(null);
    for (const r of ROUTES) expect((await r.call()).status, r.name).toBe(503);
  });
});
