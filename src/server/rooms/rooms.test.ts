import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OrgScope } from "@/server/http/org-scope";
import {
  allocateSeatSeq,
  createRoom,
  deleteRoom,
  getDeleteImpact,
  listRooms,
  updateRoom,
} from "./rooms";

const marks = vi.fn();
vi.mock("@/server/music/playback", () => ({
  dropJukebox: async () => {},
  setLoungeMark: (...a: unknown[]) => marks(...a),
}));

const scope = { orgId: "11111111-1111-4111-8111-111111111111" } as OrgScope;
const ACTOR = "22222222-2222-4222-8222-222222222222";
const RID = "33333333-3333-4333-8333-333333333333";

type Call = [string, unknown[]];
type Script = (sql: string, values: unknown[]) => unknown[] | Error;

function fakeDb(script: Script) {
  const calls: Call[] = [];
  const query = async (text: string, values: unknown[] = []) => {
    const sql = text.replace(/\s+/g, " ").trim();
    calls.push([sql, values]);
    if (/^(begin|commit|rollback)$/.test(sql)) return { rows: [] };
    const out = script(sql, values);
    if (out instanceof Error) throw out;
    return { rows: out };
  };
  const db = { query, connect: async () => ({ query, release: () => {} }) };
  const sqls = () => calls.map(([s]) => s);
  return { db, calls, sqls };
}

const roomRow = {
  id: RID,
  code: "C302",
  name: "n",
  description: null,
  floor: null,
  seat_count: 0,
  occupied_count: 0,
  disabled: false,
  music_lounge: false,
};

const impactRow = (o: Partial<Record<string, number>> = {}) => ({
  seats: 0,
  occupied: 0,
  devices: 0,
  pending: 0,
  ...o,
});

const uniq = (constraint: string) => Object.assign(new Error("dup"), { code: "23505", constraint });

describe("org scoping (R6)", () => {
  it("every statement filters org_id = $1 and binds the scope org first", async () => {
    const t = fakeDb((sql) => {
      if (sql.startsWith("select id, code, music_lounge, lobby from rooms"))
        return [{ id: RID, code: "C302", music_lounge: false }];
      if (sql.includes("as seat_count")) return [roomRow];
      if (sql.includes("count(*)::int as seats")) return [impactRow()];
      if (sql.startsWith("select id from rooms")) return [{ id: RID }];
      if (sql.startsWith("insert into rooms")) return [{ id: RID }];
      if (sql.startsWith("select id, seq")) return [{ id: "s1", seq: 1 }];
      return [];
    });
    await listRooms(t.db, scope, "admin");
    await createRoom(t.db, scope, ACTOR, {
      code: "C302",
      name: "n",
      description: null,
      floor: null,
    });
    await updateRoom(t.db, scope, ACTOR, RID, { code: "C303" });
    await getDeleteImpact(t.db, scope, RID);
    await deleteRoom(t.db, scope, ACTOR, RID, true);
    await allocateSeatSeq(t.db, scope, RID);
    const data = t.calls.filter(([s]) => !/^(begin|commit|rollback)$/.test(s));
    expect(data.length).toBeGreaterThan(10);
    for (const [sql, values] of data) {
      expect(sql).toMatch(/org_id\s*=\s*\$1/);
      expect(values[0]).toBe(scope.orgId);
    }
  });
});

describe("createRoom", () => {
  const v = { code: "C302", name: "Meeting", description: null, floor: null };

  it("insert + audit room.create in one transaction; binds the uppercase code", async () => {
    const t = fakeDb((sql) => {
      if (sql.startsWith("insert into rooms")) return [{ id: RID }];
      if (sql.includes("as seat_count")) return [roomRow];
      return [];
    });
    const r = await createRoom(t.db, scope, ACTOR, v);
    expect(r).toMatchObject({ ok: true, value: { id: RID, code: "C302" } });
    const s = t.sqls();
    expect(s[0]).toBe("begin");
    expect(s[1]).toMatch(/^insert into rooms/);
    expect(s[2]).toMatch(/^insert into audit_log/);
    expect(s.at(-1)).toBe("commit");
    expect(t.calls[1]![1]).toEqual([scope.orgId, "C302", "Meeting", null, null, null, null, null]);
    expect(t.calls[2]![1]).toEqual([
      scope.orgId,
      ACTOR,
      "room.create",
      "room",
      RID,
      JSON.stringify({ code: "C302" }),
    ]);
  });

  it("unique violation -> 409 room_code_taken and ROLLBACK", async () => {
    const t = fakeDb((sql) =>
      sql.startsWith("insert into rooms") ? uniq("rooms_org_code_key") : [],
    );
    const r = await createRoom(t.db, scope, ACTOR, v);
    expect(r).toEqual({ ok: false, status: 409, code: "room_code_taken" });
    expect(t.sqls()).toContain("rollback");
    expect(t.sqls()).not.toContain("commit");
  });

  it("an unexpected error is rethrown (the route answers 500)", async () => {
    const t = fakeDb(() => new Error("connection lost"));
    await expect(createRoom(t.db, scope, ACTOR, v)).rejects.toThrow("connection lost");
  });
});

describe("updateRoom", () => {
  const script: Script = (sql) => {
    if (sql.startsWith("select id, code, music_lounge, lobby from rooms"))
      return [{ id: RID, code: "C302", music_lounge: false }];
    if (sql.startsWith("select id, seq")) {
      return [
        { id: "s1", seq: 1 },
        { id: "s2", seq: 2 },
      ];
    }
    if (sql.includes("as seat_count")) return [{ ...roomRow, code: "C303" }];
    return [];
  };

  it("rename: lock, update room, update seats from renameSeatCodes, audit, COMMIT in one client", async () => {
    const t = fakeDb(script);
    const r = await updateRoom(t.db, scope, ACTOR, RID, { code: "C303" });
    expect(r).toMatchObject({ ok: true, value: { code: "C303" } });
    const s = t.sqls();
    expect(s[0]).toBe("begin");
    expect(s[1]).toMatch(/^select id, code, music_lounge, lobby from rooms .* for update$/);
    expect(s[2]).toMatch(/^update rooms set code = \$3, updated_at = now\(\)/);
    expect(s[3]).toMatch(/^select id, seq from seats/);
    expect(s[4]).toMatch(
      /^update seats set code = v.code,.*unnest\(\$2::uuid\[\], \$3::text\[\]\)/,
    );
    expect(t.calls[4]![1]).toEqual([scope.orgId, ["s1", "s2"], ["C303-01", "C303-02"]]);
    expect(s[5]).toMatch(/^insert into audit_log/);
    expect(JSON.parse(t.calls[5]![1][5] as string)).toEqual({
      fields: ["code"],
      from: "C302",
      to: "C303",
      seats: 2,
    });
    expect(t.calls[5]![1][2]).toBe("room.update");
    expect(s.at(-1)).toBe("commit");
  });

  it("without a code change the seats are not touched", async () => {
    const t = fakeDb(script);
    await updateRoom(t.db, scope, ACTOR, RID, { name: "New name", floor: null });
    expect(t.sqls().some((q) => /^(select id, seq|update seats)/.test(q))).toBe(false);
    expect(t.calls[2]![0]).toMatch(/set name = \$3, floor = \$4, updated_at/);
    expect(t.calls[2]![1]).toEqual([scope.orgId, RID, "New name", null]);
  });

  it("same code as the current one does not rename seats", async () => {
    const t = fakeDb(script);
    await updateRoom(t.db, scope, ACTOR, RID, { code: "C302" });
    expect(t.sqls().some((q) => q.startsWith("update seats"))).toBe(false);
  });

  it("rename failure -> ROLLBACK, no COMMIT; unique violation -> 409", async () => {
    const t = fakeDb((sql, v) =>
      sql.startsWith("update seats") ? uniq("seats_org_code_key") : script(sql, v),
    );
    const r = await updateRoom(t.db, scope, ACTOR, RID, { code: "C303" });
    expect(r).toEqual({ ok: false, status: 409, code: "room_code_taken" });
    expect(t.sqls()).toContain("rollback");
    expect(t.sqls()).not.toContain("commit");
  });

  it("missing room -> 404 not_found", async () => {
    const t = fakeDb(() => []);
    expect(await updateRoom(t.db, scope, ACTOR, RID, { name: "x" })).toEqual({
      ok: false,
      status: 404,
      code: "not_found",
    });
  });
});

describe("updateRoom: musicLounge (PRE-15)", () => {
  const lounge =
    (from: boolean): Script =>
    (sql) => {
      if (sql.startsWith("select id, code, music_lounge, lobby from rooms")) {
        return [{ id: RID, code: "C302", music_lounge: from }];
      }
      if (sql.includes("as seat_count")) return [roomRow];
      return [];
    };
  const audits = (t: ReturnType<typeof fakeDb>) =>
    t.calls
      .filter(([s]) => s.startsWith("insert into audit_log"))
      .map(([, v]) => [v[2], JSON.parse(v[5] as string)]);

  beforeEach(() => marks.mockReset());

  it("false -> true: sets the column, audits room.music_lounge only, marks after commit", async () => {
    const t = fakeDb(lounge(false));
    const r = await updateRoom(t.db, scope, ACTOR, RID, { musicLounge: true });
    expect(r.ok).toBe(true);
    const upd = t.calls.find(([s]) => s.startsWith("update rooms"))!;
    expect(upd[0]).toMatch(/^update rooms set music_lounge = \$3, updated_at = now\(\)/);
    expect(upd[1]).toEqual([scope.orgId, RID, true]);
    expect(audits(t)).toEqual([["room.music_lounge", { from: false, to: true }]]);
    expect(marks).toHaveBeenCalledWith(expect.anything(), scope, RID, true);
    expect(marks).toHaveBeenCalledTimes(1);
  });

  it("flag plus name: one update, two audit rows, room.update fields exclude the flag", async () => {
    const t = fakeDb(lounge(true));
    await updateRoom(t.db, scope, ACTOR, RID, { name: "x", musicLounge: false });
    const upd = t.calls.find(([s]) => s.startsWith("update rooms"))!;
    expect(upd[0]).toMatch(/set name = \$3, music_lounge = \$4, updated_at/);
    expect(upd[1]).toEqual([scope.orgId, RID, "x", false]);
    expect(audits(t)).toEqual([
      ["room.update", { fields: ["name"] }],
      ["room.music_lounge", { from: true, to: false }],
    ]);
    expect(marks).toHaveBeenCalledWith(expect.anything(), scope, RID, false);
  });

  it("flag equal to the current value alone: no update, no audit, no mark", async () => {
    const t = fakeDb(lounge(true));
    const r = await updateRoom(t.db, scope, ACTOR, RID, { musicLounge: true });
    expect(r.ok).toBe(true);
    expect(t.sqls().some((q) => /^(update|insert)/.test(q))).toBe(false);
    expect(t.sqls().at(-1)).toBe("commit");
    expect(marks).not.toHaveBeenCalled();
  });

  it("equal flag plus another field: room.update only", async () => {
    const t = fakeDb(lounge(true));
    await updateRoom(t.db, scope, ACTOR, RID, { name: "x", musicLounge: true });
    expect(t.calls.find(([s]) => s.startsWith("update rooms"))![0]).toMatch(
      /set name = \$3, updated_at/,
    );
    expect(audits(t)).toEqual([["room.update", { fields: ["name"] }]]);
    expect(marks).not.toHaveBeenCalled();
  });

  it("a rolled-back patch does not mark", async () => {
    const t = fakeDb((sql, v) =>
      sql.startsWith("update rooms") ? uniq("rooms_org_code_key") : lounge(false)(sql, v),
    );
    const r = await updateRoom(t.db, scope, ACTOR, RID, { code: "C9", musicLounge: true });
    expect(r).toEqual({ ok: false, status: 409, code: "room_code_taken" });
    expect(marks).not.toHaveBeenCalled();
  });
});

describe("delete impact and deleteRoom", () => {
  it("impact: 404 when the room does not exist", async () => {
    const t = fakeDb(() => []);
    expect(await getDeleteImpact(t.db, scope, RID)).toEqual({
      ok: false,
      status: 404,
      code: "not_found",
    });
  });

  it("impact maps the counts", async () => {
    const t = fakeDb((sql) =>
      sql.startsWith("select id from rooms")
        ? [{ id: RID }]
        : [impactRow({ seats: 4, occupied: 2, devices: 3, pending: 1 })],
    );
    expect(await getDeleteImpact(t.db, scope, RID)).toEqual({
      ok: true,
      value: { seats: 4, occupiedSeats: 2, placedDevices: 3, pendingRequests: 1 },
    });
  });

  it("missing room -> 404 on delete", async () => {
    const t = fakeDb(() => []);
    expect(await deleteRoom(t.db, scope, ACTOR, RID, true)).toEqual({
      ok: false,
      status: 404,
      code: "not_found",
    });
  });

  it("without force on a non-empty room -> 409 room_not_empty, ROLLBACK, nothing deleted", async () => {
    const t = fakeDb((sql) => {
      if (sql.startsWith("select id, code, music_lounge, lobby from rooms"))
        return [{ id: RID, code: "C302", music_lounge: false }];
      if (sql.includes("count(*)::int as seats")) return [impactRow({ seats: 2, occupied: 1 })];
      return [];
    });
    const r = await deleteRoom(t.db, scope, ACTOR, RID, false);
    expect(r).toEqual({ ok: false, status: 409, code: "room_not_empty" });
    const s = t.sqls();
    expect(s).toContain("rollback");
    expect(s).not.toContain("commit");
    expect(s.some((q) => /^(update devices|delete from)/.test(q))).toBe(false);
  });

  it("forced delete order: lock, counts, release devices, delete seats, delete room, audit, COMMIT", async () => {
    const t = fakeDb((sql) => {
      if (sql.startsWith("select id, code, music_lounge, lobby from rooms"))
        return [{ id: RID, code: "C302", music_lounge: false }];
      if (sql.includes("count(*)::int as seats")) {
        return [impactRow({ seats: 3, occupied: 1, devices: 2 })];
      }
      return [];
    });
    expect(await deleteRoom(t.db, scope, ACTOR, RID, true)).toEqual({ ok: true, value: null });
    const s = t.sqls();
    expect(s[0]).toBe("begin");
    expect(s[1]).toMatch(/for update$/);
    expect(s[2]).toBe(
      "select id, code from seats where org_id = $1 and room_id = $2 order by id for update",
    );
    expect(s[3]).toMatch(/count\(\*\)::int as seats/);
    expect(s[4]).toMatch(/^select id, code, occupant_id from seats/);
    expect(s[5]).toMatch(/^select q\.id, q\.subject_id, s\.code from seat_requests/);
    expect(s[6]).toMatch(/^update devices set role = 'secondary', seat_id = null/);
    expect(s[7]).toMatch(/^update presence p set/);
    expect(s[8]).toMatch(/^delete from seats/);
    expect(s[9]).toMatch(/^delete from rooms/);
    expect(s[10]).toMatch(/^insert into audit_log/);
    expect(s[11]).toBe("commit");
    expect(t.calls[10]![1][2]).toBe("room.delete");
    expect(JSON.parse(t.calls[10]![1][5] as string)).toEqual({
      code: "C302",
      seats: 3,
      devices: 2,
      pending: 0,
      forced: true,
    });
  });

  it("forced delete: reads occupants and requests before any write; notifications insert after the audit", async () => {
    const MEMBER = "11111111-1111-4111-8111-111111111111";
    const t = fakeDb((sql) => {
      if (sql.startsWith("select id, code, music_lounge, lobby from rooms"))
        return [{ id: RID, code: "C302", music_lounge: false }];
      if (sql.includes("count(*)::int as seats")) return [impactRow({ seats: 1, occupied: 1 })];
      if (sql.startsWith("select id, code, occupant_id from seats"))
        return [{ id: "s1", code: "C302-1", occupant_id: MEMBER }];
      if (sql.startsWith("insert into notifications")) return [{ member_id: MEMBER }];
      return [];
    });
    await deleteRoom(t.db, scope, ACTOR, RID, true);
    const s = t.sqls();
    const audit = s.findIndex((q) => q.startsWith("insert into audit_log"));
    const ntf = s.findIndex((q) => q.startsWith("insert into notifications"));
    expect(ntf).toBeGreaterThan(audit);
    expect(
      s.findIndex((q) => q.startsWith("select id, code, occupant_id from seats")),
    ).toBeLessThan(s.findIndex((q) => q.startsWith("delete from seats")));
    expect(s[ntf + 1]).toMatch(/^with doomed as materialized \( ?select id from notifications/);
  });

  it("forced delete: room.delete first, then seat.release per occupied seat, then seat.delete per seat, before notifications and COMMIT", async () => {
    const MEMBER = "11111111-1111-4111-8111-111111111111";
    const t = fakeDb((sql) => {
      if (sql.startsWith("select id, code, music_lounge, lobby from rooms"))
        return [{ id: RID, code: "C302", music_lounge: false }];
      if (sql.startsWith("select id, code from seats"))
        return [
          { id: "s1", code: "C302-1" },
          { id: "s2", code: "C302-2" },
        ];
      if (sql.includes("count(*)::int as seats")) return [impactRow({ seats: 2, occupied: 1 })];
      if (sql.startsWith("select id, code, occupant_id from seats"))
        return [{ id: "s1", code: "C302-1", occupant_id: MEMBER }];
      if (sql.startsWith("insert into notifications")) return [{ member_id: MEMBER }];
      return [];
    });
    await deleteRoom(t.db, scope, ACTOR, RID, true);
    const audits = t.calls.filter(([q]) => q.startsWith("insert into audit_log"));
    expect(audits.map(([, v]) => v[2])).toEqual([
      "room.delete",
      "seat.release",
      "seat.delete",
      "seat.delete",
    ]);
    expect(audits.map(([, v]) => v[4])).toEqual([RID, "s1", "s1", "s2"]);
    expect(JSON.parse(audits[1]![1][5] as string)).toEqual({
      code: "C302-1",
      room: "C302",
      roomId: RID,
      previousOccupantId: MEMBER,
      reason: "room_deleted",
    });
    expect(JSON.parse(audits[3]![1][5] as string)).toEqual({
      code: "C302-2",
      room: "C302",
      roomId: RID,
      reason: "room_deleted",
    });
    const s = t.sqls();
    const last = s.map((q, i) => (q.startsWith("insert into audit_log") ? i : -1)).pop()!;
    expect(s.findIndex((q) => q.startsWith("insert into notifications"))).toBeGreaterThan(last);
    expect(s.at(-1)).toBe("commit");
  });

  it("seats lock runs after the room lock and before the impact count, also without force", async () => {
    const t = fakeDb((sql) => {
      if (sql.startsWith("select id, code, music_lounge, lobby from rooms"))
        return [{ id: RID, code: "C302", music_lounge: false }];
      if (sql.includes("count(*)::int as seats")) return [impactRow({ seats: 2, occupied: 1 })];
      return [];
    });
    await deleteRoom(t.db, scope, ACTOR, RID, false);
    const s = t.sqls();
    const room = s.findIndex((q) =>
      q.startsWith("select id, code, music_lounge, lobby from rooms"),
    );
    const seats = s.findIndex((q) => q.startsWith("select id, code from seats"));
    const count = s.findIndex((q) => q.includes("count(*)::int as seats"));
    expect(room).toBeGreaterThan(0);
    expect(seats).toBeGreaterThan(room);
    expect(count).toBeGreaterThan(seats);
    expect(t.calls[seats]![1]).toEqual([scope.orgId, RID]);
  });

  it("an empty room is deleted without force", async () => {
    const t = fakeDb((sql) => {
      if (sql.startsWith("select id, code, music_lounge, lobby from rooms"))
        return [{ id: RID, code: "C302", music_lounge: false }];
      if (sql.includes("count(*)::int as seats")) return [impactRow({ seats: 2, pending: 5 })];
      return [];
    });
    expect(await deleteRoom(t.db, scope, ACTOR, RID, false)).toEqual({ ok: true, value: null });
    expect(t.sqls().at(-1)).toBe("commit");
  });
});

describe("allocateSeatSeq (D30)", () => {
  it("increments seat_counter with UPDATE ... RETURNING and never reads max(seq)", async () => {
    const t = fakeDb(() => [{ seat_counter: 4, code: "C302" }]);
    expect(await allocateSeatSeq(t.db, scope, RID)).toEqual({ seq: 4, roomCode: "C302" });
    expect(t.calls).toHaveLength(1);
    expect(t.calls[0]![0]).toMatch(
      /^update rooms set seat_counter = seat_counter [+] 1,.* returning seat_counter, code$/,
    );
    expect(t.calls[0]![0]).not.toMatch(/max\(/i);
  });

  it("unknown room -> null", async () => {
    const t = fakeDb(() => []);
    expect(await allocateSeatSeq(t.db, scope, RID)).toBeNull();
  });
});

describe("audit meta (SYS-03)", () => {
  it("holds only codes, field names and counts, no name or description text", async () => {
    const t = fakeDb((sql) => {
      if (sql.startsWith("select id, code, music_lounge, lobby from rooms"))
        return [{ id: RID, code: "C302", music_lounge: false }];
      if (sql.startsWith("select id, seq")) return [];
      if (sql.includes("as seat_count")) return [roomRow];
      return [];
    });
    await updateRoom(t.db, scope, ACTOR, RID, {
      code: "C303",
      name: "SECRET-NAME",
      description: "SECRET-DESC",
    });
    const audit = t.calls.find(([s]) => s.startsWith("insert into audit_log"))!;
    expect(String(audit[1][5])).not.toMatch(/SECRET/);
  });
});
