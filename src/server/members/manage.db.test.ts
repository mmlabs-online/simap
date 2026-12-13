import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  addDevice,
  addHandoff,
  addMember,
  addPendingRequest,
  addRoom,
  addSeat,
  addTransfer,
  assertTestDb,
  newOrg,
  testPool,
} from "@/test/db/fixtures";
import { dbMemberGate } from "./gate";
import {
  deactivateMember,
  getDeactivationImpact,
  getMember,
  listMembers,
  listPendingInvitations,
  markMemberRemoved,
  reactivateMember,
  requestMemberRemoval,
  updateMember,
} from "./manage";

let pool: pg.Pool;

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const NOBODY = "99999999-9999-4999-8999-999999999999"; // manager-tier calls ignore the viewer sub

const ok = <T>(r: { ok: true; value: T } | { ok: false; code?: string }): T => {
  if (!r.ok) throw new Error("expected ok, got " + JSON.stringify(r));
  return r.value;
};
const one = async (sql: string, values: unknown[]) => (await pool.query(sql, values)).rows[0];
const subOf = async (id: string): Promise<string> =>
  (await one("select sub from members where id = $1", [id])).sub;
const audits = async (orgId: string, action: string) =>
  (
    await pool.query("select meta, actor_sub from audit_log where org_id = $1 and action = $2", [
      orgId,
      action,
    ])
  ).rows;

/** Actor (a Manager with a member row), a target who sits on a seat with a primary device, and extras. */
async function world() {
  const { orgId, scope } = newOrg();
  const actor = await addMember(pool, orgId);
  const target = await addMember(pool, orgId);
  const other = await addMember(pool, orgId);
  const room = await addRoom(pool, orgId, "C1");
  const seat = await addSeat(pool, orgId, room, "C1", 1, { occupantId: target });
  const otherSeat = await addSeat(pool, orgId, room, "C1", 2, { occupantId: other });
  const primary = await addDevice(pool, orgId, target, seat, "primary");
  const borrowed = await addDevice(pool, orgId, target, otherSeat, "secondary");
  const othersSecondary = await addDevice(pool, orgId, other, seat, "secondary");
  const inventory = await addDevice(pool, orgId, target, null, "secondary");
  const freeSeat = await addSeat(pool, orgId, room, "C1", 3);
  const pending = await addPendingRequest(pool, orgId, freeSeat, target);
  const forOthers = await addPendingRequest(pool, orgId, freeSeat, other);
  await pool.query("update seat_requests set created_by_id = $2 where id = $1", [
    forOthers,
    target,
  ]);
  return {
    orgId,
    scope,
    actor,
    target,
    other,
    seat,
    otherSeat,
    primary,
    borrowed,
    othersSecondary,
    inventory,
    pending,
    forOthers,
  };
}

describe("members manage (db)", () => {
  it("impact counts seats, placed devices, primaries to demote, pending requests", async () => {
    const w = await world();
    expect(ok(await getDeactivationImpact(pool, w.scope, w.target))).toEqual({
      occupiedSeats: 1,
      placedDevices: 2,
      primaryDevicesToDemote: 1,
      pendingRequests: 1,
    });
    expect(await getDeactivationImpact(pool, w.scope, randomUUID())).toMatchObject({
      ok: false,
      status: 404,
    });
    const foreign = newOrg();
    expect(await getDeactivationImpact(pool, foreign.scope, w.target)).toMatchObject({
      ok: false,
      status: 404,
    });
  });

  it("deactivate with release: seats cleared, primary demoted, owned placed devices returned, others untouched, requests cancelled, one audit row", async () => {
    const w = await world();
    const actorSub = await subOf(w.actor);
    const m = ok(await deactivateMember(pool, w.scope, actorSub, w.target, true));
    expect(m).toMatchObject({ status: "deactivated", seatCount: 0, deviceCount: 3 });

    expect(
      (await one("select occupant_id from seats where id = $1", [w.seat])).occupant_id,
    ).toBeNull();
    expect(
      (await one("select occupant_id from seats where id = $1", [w.otherSeat])).occupant_id,
    ).toBe(w.other);
    const dev = async (id: string) => one("select role, seat_id from devices where id = $1", [id]);
    expect(await dev(w.primary)).toEqual({ role: "secondary", seat_id: null });
    expect(await dev(w.borrowed)).toEqual({ role: "secondary", seat_id: null });
    expect(await dev(w.inventory)).toEqual({ role: "secondary", seat_id: null });
    expect(await dev(w.othersSecondary)).toEqual({ role: "secondary", seat_id: w.seat });

    const req = async (id: string) =>
      one(
        "select status, decided_at is not null as decided, decided_by_id from seat_requests where id = $1",
        [id],
      );
    expect(await req(w.pending)).toEqual({
      status: "cancelled",
      decided: true,
      decided_by_id: w.actor,
    });
    expect(await req(w.forOthers)).toEqual({
      status: "pending",
      decided: false,
      decided_by_id: null,
    });

    const a = await audits(w.orgId, "member.deactivate");
    expect(a).toHaveLength(1);
    expect(a[0].meta).toEqual({
      released: true,
      seats: 1,
      devices: 2,
      demoted: 1,
      cancelledHandoffs: 0,
      cancelledRequests: 1,
    });
  });

  it("deactivate with release writes one seat.release per released seat", async () => {
    const w = await world();
    ok(await deactivateMember(pool, w.scope, await subOf(w.actor), w.target, true));
    const rows = (
      await pool.query(
        "select entity_id, meta from audit_log where org_id = $1 and action = 'seat.release'",
        [w.orgId],
      )
    ).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0].entity_id).toBe(w.seat);
    expect(rows[0].meta).toEqual({
      code: (await one("select code from seats where id = $1", [w.seat])).code,
      room: "C1",
      roomId: (await one("select room_id from seats where id = $1", [w.seat])).room_id,
      previousOccupantId: w.target,
      reason: "member_deactivated",
    });
    expect(await audits(w.orgId, "member.deactivate")).toHaveLength(1);
  });

  it("deactivate deletes the member's push subscriptions, leaves others' rows; reactivate does not restore them", async () => {
    const w = await world();
    const ins = (member: string, ep: string) =>
      pool.query(
        "insert into push_subscriptions (org_id, member_id, endpoint, p256dh, auth) values ($1, $2, $3, 'k', 'a')",
        [w.orgId, member, `https://fcm.googleapis.com/${randomUUID()}-${ep}`],
      );
    await ins(w.target, "a");
    await ins(w.target, "b");
    await ins(w.other, "c");
    const actorSub = (await pool.query("select sub from members where id = $1", [w.actor])).rows[0]
      .sub;
    ok(await deactivateMember(pool, w.scope, actorSub, w.target, true));
    const count = async (m: string) =>
      (
        await pool.query(
          "select count(*)::int as n from push_subscriptions where org_id = $1 and member_id = $2",
          [w.orgId, m],
        )
      ).rows[0].n;
    expect(await count(w.target)).toBe(0);
    expect(await count(w.other)).toBe(1);
    ok(await reactivateMember(pool, w.scope, actorSub, w.target));
    expect(await count(w.target)).toBe(0);
  });

  it("deactivate without release on a non-empty member -> 409 member_not_empty, nothing changed; on an empty member -> deactivated and pending requests cancelled", async () => {
    const w = await world();
    const actorSub = await subOf(w.actor);
    expect(await deactivateMember(pool, w.scope, actorSub, w.target, false)).toMatchObject({
      ok: false,
      status: 409,
      code: "member_not_empty",
    });
    expect((await one("select status from members where id = $1", [w.target])).status).toBe(
      "active",
    );
    expect((await one("select occupant_id from seats where id = $1", [w.seat])).occupant_id).toBe(
      w.target,
    );
    expect(await audits(w.orgId, "member.deactivate")).toHaveLength(0);
    expect(await audits(w.orgId, "seat.release")).toHaveLength(0);

    const empty = await addMember(pool, w.orgId);
    const free = await one(
      "select id from seats where org_id = $1 and occupant_id is null limit 1",
      [w.orgId],
    );
    await addPendingRequest(pool, w.orgId, free.id, empty);
    const r = ok(await deactivateMember(pool, w.scope, actorSub, empty, false));
    expect(r.status).toBe("deactivated");
    const q = await one("select status from seat_requests where subject_id = $1", [empty]);
    expect(q.status).toBe("cancelled");
    expect(await audits(w.orgId, "seat.release")).toHaveLength(0);
  });

  it("deactivate self -> 409; twice -> second is a no-op; reactivate -> active, audit, seats not restored", async () => {
    const w = await world();
    const actorSub = await subOf(w.actor);
    expect(
      await deactivateMember(pool, w.scope, await subOf(w.target), w.target, true),
    ).toMatchObject({
      ok: false,
      status: 409,
      code: "cannot_deactivate_self",
    });
    ok(await deactivateMember(pool, w.scope, actorSub, w.target, true));
    ok(await deactivateMember(pool, w.scope, actorSub, w.target, true));
    expect(await audits(w.orgId, "member.deactivate")).toHaveLength(1);

    expect(ok(await reactivateMember(pool, w.scope, actorSub, w.target)).status).toBe("active");
    ok(await reactivateMember(pool, w.scope, actorSub, w.target));
    expect(await audits(w.orgId, "member.reactivate")).toHaveLength(1);
    expect(ok(await getMember(pool, w.scope, NOBODY, "manager", w.target)).seatCount).toBe(0);
  });

  it("gate: deactivate makes dbMemberGate return deactivated; reactivate returns active on the next call", async () => {
    const w = await world();
    const actorSub = await subOf(w.actor);
    const targetSub = await subOf(w.target);
    const { createMemberGate } = await import("./gate");
    const gate = createMemberGate(() => pool);
    expect(await gate(w.scope, targetSub)).toBe("active");
    ok(await deactivateMember(pool, w.scope, actorSub, w.target, true));
    expect(await gate(w.scope, targetSub)).toBe("deactivated");
    ok(await reactivateMember(pool, w.scope, actorSub, w.target));
    expect(await gate(w.scope, targetSub)).toBe("active");
    expect(typeof dbMemberGate).toBe("function");
    expect(await gate(w.scope, randomUUID())).toBe("active");
  });

  it("employee code: duplicate in the same org -> 409; same code in another org OK; clearing frees it", async () => {
    const a = newOrg();
    const b = newOrg();
    const [a1, a2] = [await addMember(pool, a.orgId), await addMember(pool, a.orgId)];
    const b1 = await addMember(pool, b.orgId);
    const actor = randomUUID();
    ok(await updateMember(pool, a.scope, actor, a1, { employeeCode: "E1" }));
    expect(await updateMember(pool, a.scope, actor, a2, { employeeCode: "E1" })).toMatchObject({
      ok: false,
      status: 409,
      code: "employee_code_taken",
    });
    ok(await updateMember(pool, b.scope, actor, b1, { employeeCode: "E1" }));
    ok(await updateMember(pool, a.scope, actor, a1, { employeeCode: null }));
    ok(await updateMember(pool, a.scope, actor, a2, { employeeCode: "E1" }));
  });

  it("updateMember: only given fields, audit names only, deactivated members editable, group of another org -> 400", async () => {
    const a = newOrg();
    const b = newOrg();
    const m = await addMember(pool, a.orgId);
    const actor = randomUUID();
    const g = (
      await one("insert into groups (org_id, name) values ($1, 'Dev') returning id", [a.orgId])
    ).id;
    const foreign = (
      await one("insert into groups (org_id, name) values ($1, 'Dev') returning id", [b.orgId])
    ).id;

    const r = ok(
      await updateMember(pool, a.scope, actor, m, { displayName: "Trần Thị Bé", groupId: g }),
    );
    expect(r).toMatchObject({
      displayName: "Trần Thị Bé",
      employeeCode: null,
      group: { id: g, name: "Dev" },
    });
    const rows = await audits(a.orgId, "member.update");
    expect(rows).toHaveLength(1);
    expect(rows[0].meta).toEqual({ fields: ["displayName", "groupId"] });

    ok(await updateMember(pool, a.scope, actor, m, { displayName: "Trần Thị Bé" }));
    expect(await audits(a.orgId, "member.update")).toHaveLength(1);

    expect(await updateMember(pool, a.scope, actor, m, { groupId: foreign })).toMatchObject({
      ok: false,
      status: 400,
      code: "invalid_request",
    });
    expect(await updateMember(pool, b.scope, actor, m, { displayName: "x" })).toMatchObject({
      ok: false,
      status: 404,
    });

    await pool.query("update members set status = 'deactivated' where id = $1", [m]);
    expect(
      ok(await updateMember(pool, a.scope, actor, m, { employeeCode: "Z9" })).employeeCode,
    ).toBe("Z9");
  });

  it("list: search (diacritics, email, code), literal % and _, status filter, paging with equal names, true counts with capped refs, org isolation", async () => {
    const a = newOrg();
    const other = newOrg();
    await addMember(pool, other.orgId);
    const ids: string[] = [];
    const names = ["Nguyễn Văn A", "Nguyễn Văn A", "Nguyễn Văn A", "Trần 50%_x", "Lê Bình"];
    for (const n of names) {
      const id = await addMember(pool, a.orgId);
      await pool.query("update members set display_name = $2 where id = $1", [id, n]);
      ids.push(id);
    }
    await pool.query(
      "update members set employee_code = 'EMP-77', email = 'binh.le@simap.example', status = 'deactivated' where id = $1",
      [ids[4]],
    );

    const find = async (f: Partial<Parameters<typeof listMembers>[4]>) =>
      (
        await listMembers(pool, a.scope, NOBODY, "manager", { status: "all", limit: 50, ...f })
      ).items.map((i) => i.id);

    expect(await find({})).toHaveLength(5);
    expect((await find({ q: "Nguyễn" })).sort()).toEqual([ids[0], ids[1], ids[2]].sort());
    expect((await find({ q: "nguyen" })).sort()).toEqual([ids[0], ids[1], ids[2]].sort());
    expect((await find({ q: "NGUYEN" })).sort()).toEqual([ids[0], ids[1], ids[2]].sort());
    expect(await find({ q: "le binh" })).toEqual([ids[4]]);
    expect(await find({ q: "binh.le@" })).toEqual([ids[4]]);
    expect(await find({ q: "emp-77" })).toEqual([ids[4]]);
    expect(await find({ q: "50%_" })).toEqual([ids[3]]);
    expect(await find({ q: "%" })).toEqual([ids[3]]);
    expect(await find({ q: "_" })).toEqual([ids[3]]);
    expect(await find({ status: "deactivated" })).toEqual([ids[4]]);
    expect(await find({ status: "active" })).toHaveLength(4);

    const seen: string[] = [];
    let cursor: { k: string; id: string } | undefined;
    const { decodeMemberCursor } = await import("@/lib/members/cursor");
    for (let i = 0; i < 10; i++) {
      const page = await listMembers(pool, a.scope, NOBODY, "manager", {
        status: "all",
        limit: 2,
        ...(cursor && { cursor }),
      });
      seen.push(...page.items.map((m) => m.id));
      if (!page.nextCursor) break;
      cursor = decodeMemberCursor(page.nextCursor)!;
    }
    expect([...seen].sort()).toEqual([...ids].sort());
    expect(new Set(seen).size).toBe(5);

    // counts are true while refs are capped at 20
    const room = await addRoom(pool, a.orgId, "BIG");
    for (let i = 1; i <= 22; i++)
      await addSeat(pool, a.orgId, room, "BIG", i, { occupantId: ids[0]! });
    const big = (
      await listMembers(pool, a.scope, NOBODY, "manager", { status: "all", limit: 50 })
    ).items.find((m) => m.id === ids[0])!;
    expect(big.seatCount).toBe(22);
    expect(big.seats).toHaveLength(20);
    const full = ok(await getMember(pool, a.scope, NOBODY, "manager", ids[0]!));
    expect(full.seats).toHaveLength(22);
    expect(await getMember(pool, other.scope, NOBODY, "manager", ids[0]!)).toMatchObject({
      ok: false,
      status: 404,
    });
  });

  it("invitations: only pending, unexpired, own org; empty table -> []", async () => {
    const a = newOrg();
    const b = newOrg();
    expect(await listPendingInvitations(pool, a.scope)).toEqual([]);
    const ins = (org: string, email: string, status: string, exp: string | null) =>
      pool.query(
        `insert into invitations (org_id, email, role, invited_by_sub, status, expires_at)
         values ($1, $2, 'simap:user', $3, $4, ${exp ?? "null"})`,
        [org, email, randomUUID(), status],
      );
    await ins(a.orgId, "p1@x.vn", "pending", "now() + interval '1 day'");
    await ins(a.orgId, "p2@x.vn", "pending", null);
    await ins(a.orgId, "old@x.vn", "pending", "now() - interval '1 day'");
    await ins(a.orgId, "acc@x.vn", "accepted", null);
    await ins(b.orgId, "other@x.vn", "pending", null);
    const list = await listPendingInvitations(pool, a.scope);
    expect(list.map((i) => i.email).sort()).toEqual(["p1@x.vn", "p2@x.vn"]);
    expect(Object.keys(list[0]!).sort()).toEqual(["createdAt", "email", "expiresAt", "id", "role"]);
  });

  it("deactivate cancels pending handoffs from and to the member; devices stay owned", async () => {
    const w = await world();
    const actorSub = await subOf(w.actor);
    const mk = (owner: string) => addDevice(pool, w.orgId, owner, null, "secondary");
    const d1 = await mk(w.target);
    const d2 = await mk(w.other);
    const d3 = await mk(w.target);
    const d4 = await mk(w.other);
    const hFrom = await addTransfer(pool, w.orgId, d1, w.target, w.other);
    const hTo = await addTransfer(pool, w.orgId, d2, w.other, w.target);
    const hRet = await addHandoff(pool, w.orgId, d3, w.target, "pending");
    const hUnrelated = await addTransfer(pool, w.orgId, d4, w.other, w.actor);
    ok(await deactivateMember(pool, w.scope, actorSub, w.target, true));
    const st = async (id: string) =>
      one(
        "select status, decided_by_id, decided_at is not null as decided from device_handoffs where id = $1",
        [id],
      );
    for (const h of [hFrom, hTo, hRet]) {
      expect(await st(h)).toEqual({ status: "cancelled", decided_by_id: w.actor, decided: true });
    }
    expect((await st(hUnrelated)).status).toBe("pending");
    expect((await one("select owner_id from devices where id = $1", [d1])).owner_id).toBe(w.target);
    expect(await audits(w.orgId, "device.transfer_cancel")).toHaveLength(2);
    const ret = await audits(w.orgId, "device.return_cancel");
    expect(ret).toHaveLength(1);
    expect(ret[0].meta).toMatchObject({ byDeactivation: true, memberId: w.target });
    const a = await audits(w.orgId, "member.deactivate");
    expect(a[0].meta).toMatchObject({ cancelledHandoffs: 3 });
  });

  it("noop and refused deactivations cancel nothing; an actor with no member row falls back to the target", async () => {
    const w = await world();
    const actorSub = await subOf(w.actor);
    const d = await addDevice(pool, w.orgId, w.target, null, "secondary");
    const h = await addHandoff(pool, w.orgId, d, w.target, "pending");
    expect(await deactivateMember(pool, w.scope, actorSub, w.target, false)).toMatchObject({
      ok: false,
      code: "member_not_empty",
    });
    expect(
      await deactivateMember(pool, w.scope, await subOf(w.target), w.target, true),
    ).toMatchObject({ ok: false, code: "cannot_deactivate_self" });
    const status = async () =>
      (await one("select status from device_handoffs where id = $1", [h])).status;
    expect(await status()).toBe("pending");
    ok(await deactivateMember(pool, w.scope, randomUUID(), w.target, true));
    expect(
      await one("select status, decided_by_id from device_handoffs where id = $1", [h]),
    ).toEqual({ status: "cancelled", decided_by_id: w.target });
  });
});

describe("members (db): device visibility", () => {
  /** A (Nguyễn Văn Ân, 2 devices) and B (1 device, 1 seat). */
  async function visWorld() {
    const { orgId, scope } = newOrg();
    const a = await addMember(pool, orgId);
    const b = await addMember(pool, orgId);
    // Fixed emails: the random fixture uuid email can contain "e-a" and collide with the `q: "E-A"` filter (BUG-029).
    await pool.query(
      "update members set display_name = $2, employee_code = 'E-A', email = 'a.vis@simap.example' where id = $1",
      [a, "Nguyễn Văn Ân"],
    );
    await pool.query(
      "update members set display_name = 'Bình', employee_code = 'E-B', email = 'b.vis@simap.example' where id = $1",
      [b],
    );
    const room = await addRoom(pool, orgId, "C1");
    const bSeat = await addSeat(pool, orgId, room, "C1", 1, { occupantId: b });
    await addDevice(pool, orgId, a, null, "secondary");
    await addDevice(pool, orgId, a, null, "secondary");
    await addDevice(pool, orgId, b, bSeat, "secondary");
    return { orgId, scope, a, b, bSeat, aSub: await subOf(a) };
  }
  const f = { status: "all", limit: 50 } as const;

  it("user A: own row full; B has deviceCount null and devices [] but seats and names unchanged", async () => {
    const w = await visWorld();
    const items = (await listMembers(pool, w.scope, w.aSub, "user", f)).items;
    const a = items.find((m) => m.id === w.a)!;
    const b = items.find((m) => m.id === w.b)!;
    expect(a.deviceCount).toBe(2);
    expect(a.devices).toHaveLength(2);
    expect(a.displayName).toBe("Nguyễn Văn Ân");
    expect(b.deviceCount).toBeNull();
    expect(b.devices).toEqual([]);
    expect(b.seatCount).toBe(1);
    expect(b.seats).toEqual([{ id: w.bSeat, code: "C1-01" }]);
    expect(b.displayName).toBe("Bình");
    expect(b.employeeCode).toBe("E-B");
  });

  it("getMember as user: B null/[]; A full; filters and paging pick the same ids as manager", async () => {
    const w = await visWorld();
    const gb = ok(await getMember(pool, w.scope, w.aSub, "user", w.b));
    expect(gb.deviceCount).toBeNull();
    expect(gb.devices).toEqual([]);
    expect(gb.seatCount).toBe(1);
    const ga = ok(await getMember(pool, w.scope, w.aSub, "user", w.a));
    expect(ga.deviceCount).toBe(2);
    expect(ga.devices).toHaveLength(2);
    for (const filter of [
      { q: "binh" },
      { q: "E-A" },
      { limit: 1 },
      { status: "active" as const },
    ]) {
      const u = await listMembers(pool, w.scope, w.aSub, "user", { ...f, ...filter });
      const m = await listMembers(pool, w.scope, w.aSub, "manager", { ...f, ...filter });
      expect(u.items.map((i) => i.id)).toEqual(m.items.map((i) => i.id));
      expect(u.nextCursor).toEqual(m.nextCursor);
    }
  });

  it("q matches another member's email for a manager but not for a user (D69)", async () => {
    const w = await visWorld();
    await pool.query("update members set email = 'e-a@simap.example' where id = $1", [w.b]);
    const q = { ...f, q: "E-A" };
    const u = await listMembers(pool, w.scope, w.aSub, "user", q);
    const m = await listMembers(pool, w.scope, w.aSub, "manager", q);
    expect(u.items.map((i) => i.id)).toEqual([w.a]);
    expect(m.items.map((i) => i.id).sort()).toEqual([w.a, w.b].sort());
  });

  it("paging with tied display names is total and complete", async () => {
    const { orgId, scope } = newOrg();
    const ids: string[] = [];
    for (const name of ["Bình", "Bình", "bình", "Bình"]) {
      const id = await addMember(pool, orgId);
      await pool.query("update members set display_name = $2 where id = $1", [id, name]);
      ids.push(id);
    }
    const sub = await subOf(ids[0]);
    const { decodeMemberCursor } = await import("@/lib/members/cursor");
    for (const tier of ["user", "manager"] as const) {
      const seen: string[] = [];
      let cursor: { k: string; id: string } | undefined;
      for (let i = 0; i < 10; i++) {
        const page = await listMembers(pool, scope, sub, tier, {
          status: "all",
          limit: 1,
          ...(cursor && { cursor }),
        });
        seen.push(...page.items.map((m) => m.id));
        if (!page.nextCursor) break;
        cursor = decodeMemberCursor(page.nextCursor)!;
      }
      // all share lower(name) "bình", so the order is id ascending
      expect(seen).toEqual([...ids].sort());
    }
  });

  it("a user sub with no member row sees every row hidden; manager and admin see every row full", async () => {
    const w = await visWorld();
    const none = await listMembers(pool, w.scope, randomUUID(), "user", f);
    expect(none.items).toHaveLength(2);
    for (const m of none.items) {
      expect(m.deviceCount).toBeNull();
      expect(m.devices).toEqual([]);
    }
    for (const tier of ["manager", "admin"] as const) {
      const r = await listMembers(pool, w.scope, randomUUID(), tier, f);
      expect(r.items.find((m) => m.id === w.a)!.deviceCount).toBe(2);
      expect(r.items.find((m) => m.id === w.b)!.deviceCount).toBe(1);
      expect(r.items.find((m) => m.id === w.b)!.devices).toHaveLength(1);
    }
  });

  it("email: a user sees only their own, in list and detail; q by another's email matches nothing; manager and admin see all", async () => {
    const w = await visWorld();
    await pool.query("update members set email = 'an.own@simap.example' where id = $1", [w.a]);
    await pool.query("update members set email = 'Binh.Other@simap.example' where id = $1", [w.b]);
    const items = (await listMembers(pool, w.scope, w.aSub, "user", f)).items;
    expect(items.find((m) => m.id === w.a)!.email).toBe("an.own@simap.example");
    expect(items.find((m) => m.id === w.b)!.email).toBeNull();
    expect(ok(await getMember(pool, w.scope, w.aSub, "user", w.a)).email).toBe(
      "an.own@simap.example",
    );
    expect(ok(await getMember(pool, w.scope, w.aSub, "user", w.b)).email).toBeNull();
    const ids = async (tier: "user" | "manager" | "admin", q: string) =>
      (
        await listMembers(pool, w.scope, tier === "user" ? w.aSub : NOBODY, tier, { ...f, q })
      ).items.map((i) => i.id);
    expect(await ids("user", "binh.other")).toEqual([]);
    expect(await ids("user", "simap.example")).toEqual([w.a]);
    expect(await ids("user", "an.own")).toEqual([w.a]);
    expect(await ids("user", "binh")).toEqual([w.b]);
    expect(await ids("user", "E-B")).toEqual([w.b]);
    for (const tier of ["manager", "admin"] as const) {
      expect(await ids(tier, "binh.other")).toEqual([w.b]);
      const all = (await listMembers(pool, w.scope, NOBODY, tier, f)).items;
      expect(all.map((m) => m.email).sort()).toEqual([
        "Binh.Other@simap.example",
        "an.own@simap.example",
      ]);
    }
  });
});

describe("members (db): photo fields (SIM-046.2)", () => {
  it("photo fields: list and detail carry hasPhoto/photoVersion; JSON has no Drive id", async () => {
    const { orgId, scope } = newOrg();
    const a = await addMember(pool, orgId);
    const b = await addMember(pool, orgId);
    await pool.query(
      "update members set photo_drive_file_id = 'file_abcdefghij', photo_version = 2 where id = $1",
      [b],
    );
    const f = { status: "all", limit: 50 } as const;
    const aSub = await subOf(a);
    const lists = [
      await listMembers(pool, scope, aSub, "user", f),
      await listMembers(pool, scope, NOBODY, "manager", f),
    ];
    for (const l of lists) {
      expect(l.items.find((m) => m.id === b)).toMatchObject({ hasPhoto: true, photoVersion: 2 });
      expect(l.items.find((m) => m.id === a)).toMatchObject({ hasPhoto: false, photoVersion: 0 });
    }
    const detail = ok(await getMember(pool, scope, NOBODY, "manager", b));
    expect(detail).toMatchObject({ hasPhoto: true, photoVersion: 2 });
    for (const v of [...lists, detail]) {
      const json = JSON.stringify(v);
      expect(json).not.toContain("file_abcdefghij");
      expect(json.toLowerCase()).not.toContain("drive");
    }
  });
});

describe("members (db): removal (SIM-020.1)", () => {
  const state = async (id: string) =>
    one(
      "select status, removal_requested_at is not null as requested, left_org_at from members where id = $1",
      [id],
    );
  const noWrites = async (w: { orgId: string }) => {
    expect(await audits(w.orgId, "member.removal_requested")).toHaveLength(0);
    expect(await audits(w.orgId, "member.deactivate")).toHaveLength(0);
  };

  it("requestMemberRemoval releases seats and devices, deactivates, sets removal_requested_at and returns sub", async () => {
    const w = await world();
    const r = ok(await requestMemberRemoval(pool, w.scope, await subOf(w.actor), w.target));
    expect(r.sub).toBe(await subOf(w.target));
    expect(r.member).toMatchObject({
      status: "deactivated",
      seatCount: 0,
      removalPending: true,
      leftOrgAt: null,
    });
    expect(
      (await one("select occupant_id from seats where id = $1", [w.seat])).occupant_id,
    ).toBeNull();
    expect(await one("select role, seat_id from devices where id = $1", [w.primary])).toEqual({
      role: "secondary",
      seat_id: null,
    });
    expect(await audits(w.orgId, "member.removal_requested")).toHaveLength(1);
    expect(await audits(w.orgId, "seat.release")).toHaveLength(1);
  });

  it("requestMemberRemoval twice: second call returns sub, writes no second audit", async () => {
    const w = await world();
    const actorSub = await subOf(w.actor);
    ok(await requestMemberRemoval(pool, w.scope, actorSub, w.target));
    const again = ok(await requestMemberRemoval(pool, w.scope, actorSub, w.target));
    expect(again.sub).toBe(await subOf(w.target));
    expect(again.member.removalPending).toBe(true);
    expect(await audits(w.orgId, "member.removal_requested")).toHaveLength(1);
    expect(await audits(w.orgId, "member.deactivate")).toHaveLength(1);
  });

  it("self removal -> 409 cannot_deactivate_self; no status change, no marker, no audit", async () => {
    const w = await world();
    expect(
      await requestMemberRemoval(pool, w.scope, await subOf(w.target), w.target),
    ).toMatchObject({ ok: false, status: 409, code: "cannot_deactivate_self" });
    expect(await state(w.target)).toMatchObject({ status: "active", requested: false });
    await noWrites(w);
  });

  it("refused removal (self, other org, unknown id) leaves no marker and no audit", async () => {
    const w = await world();
    const actorSub = await subOf(w.actor);
    await requestMemberRemoval(pool, w.scope, await subOf(w.target), w.target);
    await requestMemberRemoval(pool, newOrg().scope, actorSub, w.target);
    expect(await requestMemberRemoval(pool, w.scope, actorSub, randomUUID())).toMatchObject({
      ok: false,
      status: 404,
    });
    expect(await state(w.target)).toMatchObject({ status: "active", requested: false });
    await noWrites(w);
  });

  it("removal pending survives: list DTO has removalPending true until markMemberRemoved", async () => {
    const w = await world();
    const actorSub = await subOf(w.actor);
    ok(await requestMemberRemoval(pool, w.scope, actorSub, w.target));
    const f = { status: "all", limit: 50 } as never;
    const pendingOf = async () =>
      (await listMembers(pool, w.scope, NOBODY, "admin", f)).items.find((m) => m.id === w.target)!
        .removalPending;
    expect(await pendingOf()).toBe(true);
    ok(await markMemberRemoved(pool, w.scope, actorSub, w.target));
    expect(await pendingOf()).toBe(false);
  });

  it("isAdmin on list and detail follows the members.tier snapshot (display hint only)", async () => {
    const w = await world();
    const isAdminOf = async () =>
      ok(await getMember(pool, w.scope, NOBODY, "manager", w.target)).isAdmin;
    expect(await isAdminOf()).toBe(false);
    await pool.query("update members set tier = 'admin' where id = $1", [w.target]);
    expect(await isAdminOf()).toBe(true);
    const f = { status: "all", limit: 50 } as never;
    const listed = (await listMembers(pool, w.scope, NOBODY, "manager", f)).items;
    expect(listed.find((m) => m.id === w.target)!.isAdmin).toBe(true);
  });

  it("markMemberRemoved twice: one member.removed audit, left_org_at unchanged, removalPending false", async () => {
    const w = await world();
    const actorSub = await subOf(w.actor);
    ok(await requestMemberRemoval(pool, w.scope, actorSub, w.target));
    const first = ok(await markMemberRemoved(pool, w.scope, actorSub, w.target));
    expect(first).toMatchObject({ removalPending: false, status: "deactivated" });
    expect(first.leftOrgAt).not.toBeNull();
    const second = ok(await markMemberRemoved(pool, w.scope, actorSub, w.target));
    expect(second.leftOrgAt).toBe(first.leftOrgAt);
    expect(await audits(w.orgId, "member.removed")).toHaveLength(1);
  });

  it("markMemberRemoved keeps an earlier left_org_at set by a sync", async () => {
    const w = await world();
    const actorSub = await subOf(w.actor);
    ok(await requestMemberRemoval(pool, w.scope, actorSub, w.target));
    await pool.query("update members set left_org_at = '2026-01-02T03:04:05Z' where id = $1", [
      w.target,
    ]);
    const m = ok(await markMemberRemoved(pool, w.scope, actorSub, w.target));
    expect(m.leftOrgAt).toBe("2026-01-02T03:04:05.000Z");
    expect(m.removalPending).toBe(false);
  });

  it("markMemberRemoved without a request -> 409 removal_not_requested, no write", async () => {
    const w = await world();
    expect(await markMemberRemoved(pool, w.scope, await subOf(w.actor), w.target)).toMatchObject({
      ok: false,
      status: 409,
      code: "removal_not_requested",
    });
    expect(await state(w.target)).toMatchObject({ requested: false, left_org_at: null });
    expect(await audits(w.orgId, "member.removed")).toHaveLength(0);
  });

  it("other org id -> 404 for requestMemberRemoval and markMemberRemoved", async () => {
    const w = await world();
    const actorSub = await subOf(w.actor);
    ok(await requestMemberRemoval(pool, w.scope, actorSub, w.target));
    const foreign = newOrg();
    for (const r of [
      await requestMemberRemoval(pool, foreign.scope, actorSub, w.target),
      await markMemberRemoved(pool, foreign.scope, actorSub, w.target),
    ]) {
      expect(r).toMatchObject({ ok: false, status: 404 });
    }
    expect(await state(w.target)).toMatchObject({ requested: true, left_org_at: null });
  });

  it("reactivate clears a pending removal (removalPending false, audit meta cancelledRemoval)", async () => {
    const w = await world();
    const actorSub = await subOf(w.actor);
    ok(await requestMemberRemoval(pool, w.scope, actorSub, w.target));
    const m = ok(await reactivateMember(pool, w.scope, actorSub, w.target));
    expect(m).toMatchObject({ status: "active", removalPending: false });
    expect((await audits(w.orgId, "member.reactivate"))[0].meta).toEqual({
      cancelledRemoval: true,
    });
  });
});
