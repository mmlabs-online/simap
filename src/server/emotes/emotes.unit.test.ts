import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OrgScope } from "@/server/http/org-scope";
import { createEmoteLimiter, createEmoteStore, type Emotes } from "@/server/realtime/emotes";

const signalRoomLocal = vi.fn();
vi.mock("@/server/realtime", () => ({
  signalRoomLocal: (...a: unknown[]) => signalRoomLocal(...a),
}));

const { sendEmote, listRoomEmotes } = await import("./emotes");

const NOW = new Date("2026-12-01T05:00:00.000Z");
const ROOM = "room-1";
const scope = { orgId: "org-1" } as unknown as OrgScope;

type Row = Record<string, unknown>;
const world = {
  roomExists: true,
  members: new Map<string, string>(),
  active: new Map<string, { room: string }>(),
};
const db = {
  connect: vi.fn(),
  query: vi.fn(async (text: string, values: unknown[]): Promise<{ rows: Row[] }> => {
    if (/from rooms r\b/.test(text)) return { rows: world.roomExists ? [{ "?column?": 1 }] : [] };
    if (/from members where/.test(text)) {
      const id = world.members.get(values[1] as string);
      return { rows: id ? [{ id }] : [] };
    }
    if (/from presence p/.test(text)) {
      const a = world.active.get(values[1] as string);
      return { rows: a ? [{ room_id: a.room }] : [] };
    }
    throw new Error(`unexpected sql: ${text}`);
  }),
};

let deps: Emotes;
const send = (sub: string, access: "member" | "super_admin" = "member") =>
  sendEmote(db as never, scope, sub, access, "user", ROOM, "heart", NOW, deps);

beforeEach(() => {
  world.roomExists = true;
  world.members = new Map([["sub-a", "member-a"]]);
  world.active = new Map([["member-a", { room: ROOM }]]);
  signalRoomLocal.mockClear();
  db.query.mockClear();
  const now = () => NOW.getTime();
  deps = { store: createEmoteStore({ now }), limiter: createEmoteLimiter({ now }) };
});

describe("sendEmote", () => {
  it("room not visible in the token's org: 404, nothing stored, no signal", async () => {
    world.roomExists = false;
    expect(await send("sub-a")).toEqual({ ok: false, status: 404, code: "not_found" });
    expect(deps.store.list("org-1", ROOM)).toEqual([]);
    expect(signalRoomLocal).not.toHaveBeenCalled();
  });

  it("super_admin, no member row, no active check-in: 409 not_checked_in, nothing stored", async () => {
    const refused = { ok: false, status: 409, code: "not_checked_in" };
    expect(await send("sub-a", "super_admin")).toEqual(refused);
    expect(await send("sub-x")).toEqual(refused);
    world.active.clear();
    expect(await send("sub-a")).toEqual(refused);
    expect(deps.store.list("org-1", ROOM)).toEqual([]);
    expect(signalRoomLocal).not.toHaveBeenCalled();
  });

  it("checked in to another room: 422 not_checked_in_here, nothing stored", async () => {
    world.active.set("member-a", { room: "other" });
    expect(await send("sub-a")).toEqual({ ok: false, status: 422, code: "not_checked_in_here" });
    expect(deps.store.list("org-1", ROOM)).toEqual([]);
    expect(signalRoomLocal).not.toHaveBeenCalled();
  });

  it("sends: stores and signals emotes once; every query passes the scope org as $1", async () => {
    const r = await send("sub-a");
    expect(r).toMatchObject({
      ok: true,
      value: { memberId: "member-a", emote: "heart", remainingMs: 5000 },
    });
    expect(deps.store.list("org-1", ROOM)).toHaveLength(1);
    expect(signalRoomLocal).toHaveBeenCalledTimes(1);
    expect(signalRoomLocal).toHaveBeenCalledWith("org-1", ROOM, "emotes");
    for (const call of db.query.mock.calls) expect(call[1][0]).toBe("org-1");
  });
});

describe("listRoomEmotes", () => {
  it("returns live entries sorted by member id; 404 for an invisible room", async () => {
    deps.store.set("org-1", ROOM, "b", "wave");
    deps.store.set("org-1", ROOM, "a", "coffee");
    const r = await listRoomEmotes(db as never, scope, "user", ROOM, deps);
    expect(r.ok && r.value.emotes.map((e) => e.memberId)).toEqual(["a", "b"]);
    world.roomExists = false;
    expect(await listRoomEmotes(db as never, scope, "user", ROOM, deps)).toEqual({
      ok: false,
      status: 404,
      code: "not_found",
    });
  });
});
