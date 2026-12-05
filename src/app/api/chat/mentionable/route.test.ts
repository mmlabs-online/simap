import { fromAvatarLook } from "@/lib/sprites/character";
import { derivedChoice, lookFromChoice } from "@/lib/sprites/pixel-look";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const listMentionable = vi.fn();
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/chat/mentionable", () => ({
  listMentionable: (...a: unknown[]) => listMentionable(...a),
}));

const { GET } = await import("./route");

const getPool = vi.fn<() => unknown>(() => ({}));
const ISSUER = "https://api.mmlabs.online";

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
const get = (qs = "", headers: Record<string, string> = { authorization: "Bearer t" }) =>
  GET(new Request(`http://x/api/chat/mentionable${qs}`, { headers }), {
    params: Promise.resolve({}),
  });

beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  listMentionable.mockReset();
  fakeAuth();
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("GET /api/chat/mentionable", () => {
  it("401 without a token, service not called", async () => {
    globalThis.__simapAuth = undefined;
    expect((await get("", {})).status).toBe(401);
    expect(listMentionable).not.toHaveBeenCalled();
  });
  it("400 on 51 code points and on a repeated q", async () => {
    for (const qs of [`?q=${"a".repeat(51)}`, "?q=a&q=b"]) {
      const r = await get(qs);
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: { code: "invalid_request" } });
    }
    expect(listMentionable).not.toHaveBeenCalled();
  });
  it("503 without a pool", async () => {
    getPool.mockImplementation(() => null);
    expect((await get()).status).toBe(503);
  });
  it("200 passes the folded q and returns { members } with no-store", async () => {
    const members = [
      {
        id: "m1",
        displayName: "Đỗ An",
        character: fromAvatarLook(lookFromChoice(derivedChoice("t"))),
        hasPhoto: false,
        photoVersion: 0,
      },
    ];
    listMentionable.mockResolvedValue(members);
    const r = await get(`?q=${encodeURIComponent(" ĐỖ ")}`);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ members });
    const a = listMentionable.mock.calls[0]!;
    expect(a[1]).toEqual(expect.objectContaining({ orgId: "o1" }));
    expect(a[2]).toBe("do");
  });
});
