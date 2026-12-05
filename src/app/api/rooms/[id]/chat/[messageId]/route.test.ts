import { fromAvatarLook } from "@/lib/sprites/character";
import { derivedChoice, lookFromChoice } from "@/lib/sprites/pixel-look";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const deleteMessage = vi.fn();
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/chat/chat", () => ({
  deleteMessage: (...a: unknown[]) => deleteMessage(...a),
}));

const { DELETE } = await import("./route");

const getPool = vi.fn<() => unknown>(() => ({}));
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

const del = (id: string, messageId: string, headers: Record<string, string> = authz) =>
  DELETE(new Request(`http://x/api/rooms/${id}/chat/${messageId}`, { method: "DELETE", headers }), {
    params: Promise.resolve({ id, messageId }),
  });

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
  body: null,
  deleted: true,
};

beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  deleteMessage.mockReset();
  fakeAuth();
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("DELETE /api/rooms/[id]/chat/[messageId]", () => {
  it("non-uuid room id or bad message id -> 404, service not called", async () => {
    expect((await del("nope", "7")).status).toBe(404);
    for (const m of ["0", "abc", "01"]) expect((await del(ID, m)).status).toBe(404);
    expect(deleteMessage).not.toHaveBeenCalled();
  });
  it("200 no-store with { message }; service called with scope, sub, access, tier, ids", async () => {
    deleteMessage.mockResolvedValue({ ok: true, value: DTO });
    const r = await del(ID, "7");
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ message: DTO });
    const a = deleteMessage.mock.calls[0]!;
    expect(a[1]).toEqual(expect.objectContaining({ orgId: "o1" }));
    expect(a.slice(2, 7)).toEqual(["s1", "member", "user", ID, "7"]);
  });
  it("maps 404 and 422 not_allowed; never 401/403 from the handler", async () => {
    deleteMessage.mockResolvedValue({ ok: false, status: 404, code: "not_found" });
    expect((await del(ID, "7")).status).toBe(404);
    deleteMessage.mockResolvedValue({ ok: false, status: 422, code: "not_allowed" });
    const r = await del(ID, "7");
    expect(r.status).toBe(422);
    expect(await r.json()).toEqual({ error: { code: "not_allowed" } });
  });
  it("401 without a token, service not called", async () => {
    globalThis.__simapAuth = undefined;
    expect((await del(ID, "7", {})).status).toBe(401);
    expect(deleteMessage).not.toHaveBeenCalled();
  });
  it("503 without a pool", async () => {
    getPool.mockImplementation(() => null);
    expect((await del(ID, "7")).status).toBe(503);
  });
});
