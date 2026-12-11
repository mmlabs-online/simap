import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { PixelLookV2 } from "@/lib/character-look/types";
import {
  addDevice,
  addHandoff,
  addMember,
  addRoom,
  addSeat,
  addTransfer,
  assertTestDb,
  newOrg,
  testPool,
  waitForLockWait,
} from "@/test/db/fixtures";
import { confirmHandoff, startExtension, takeBack } from "@/server/devices/handoffs";
import { getOrCreateMember, setOwnDisplayName } from "@/server/members/members";
import { deactivateMember } from "@/server/members/manage";
import { getOwnLook, resetOwnLook, saveOwnLook } from "@/server/members/look";
import { applyProviderCheckIn, checkIn, checkOut } from "@/server/presence/presence";
import { reversePoints } from "./reversals";
import { checkOwnProfileComplete, grantAuto } from "./auto";

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const TODAY = "2026-12-09";
const EARLY = new Date("2026-12-09T01:30:00.000Z"); // 08:30 UTC+7
const T0 = new Date("2026-12-09T01:59:59.000Z");
const CUTOFF = new Date("2026-12-09T02:00:00.000Z"); // 09:00:00 UTC+7
const LATE = new Date("2026-12-09T02:30:00.000Z");

const one = async (sql: string, v: unknown[]) => (await pool.query(sql, v)).rows[0];
const subOf = async (id: string) =>
  (await one("select sub from members where id = $1", [id])).sub as string;
const ledger = async (orgId: string) =>
  (
    await pool.query(
      `select member_id, amount, source, ref, reason, actor, created_at, to_char(earn_month, 'YYYY-MM-DD') as earn_month
       from points_ledger where org_id = $1 order by created_at, id`,
      [orgId],
    )
  ).rows;

/** Switches points on for the org (raw insert); `over` maps columns to values. */
async function pointsOn(orgId: string, over: Record<string, unknown> = {}) {
  const all = { enabled: true, ...over };
  const cols = ["org_id", ...Object.keys(all)];
  const vals = [orgId, ...Object.values(all)];
  await pool.query(
    `insert into points_settings (${cols.join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")})`,
    vals,
  );
}

/** Room R with a seat for member x; z acts as the Admin / Manager. */
async function world(on: boolean | Record<string, unknown> = true) {
  const o = newOrg();
  const room = await addRoom(pool, o.orgId, "R", { seatCounter: 2 });
  const x = await addMember(pool, o.orgId);
  const z = await addMember(pool, o.orgId);
  await addSeat(pool, o.orgId, room, "R", 1, { occupantId: x });
  if (on) await pointsOn(o.orgId, on === true ? {} : on);
  return { ...o, room, x, z, sx: await subOf(x), sz: await subOf(z) };
}
type W = Awaited<ReturnType<typeof world>>;

/** A held device of x with the expiry; returns the device and a pending return started at `startedAt`. */
async function heldReturn(w: W, expiresOn: string | null, startedAt: string, requestedBy = w.x) {
  const d = await addDevice(pool, w.orgId, w.x, null, "secondary");
  await pool.query("update devices set holding_expires_on = $2 where id = $1", [d, expiresOn]);
  const h = await addHandoff(pool, w.orgId, d, w.x, "pending");
  await pool.query(
    "update device_handoffs set created_at = $2, requested_by_id = $3 where id = $1",
    [h, startedAt, requestedBy],
  );
  return { d, h };
}
const confirmReturn = (w: W, h: string) => confirmHandoff(pool, w.scope, w.sz, "admin", h, TODAY);

describe("early check-in (self)", () => {
  it("pays once before the cutoff; the row has the work date, no reason, actor system, created_at = start of the work date", async () => {
    const w = await world();
    expect((await checkIn(pool, w.scope, w.sx, w.room, T0)).ok).toBe(true);
    const rows = await ledger(w.orgId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      member_id: w.x,
      amount: 5,
      source: "checkin_early",
      ref: TODAY,
      reason: null,
      actor: "system",
      earn_month: "2026-12-01",
    });
    expect(rows[0].created_at.toISOString()).toBe("2026-12-08T17:00:00.000Z");
  });

  it("reopen and same-room repeat do not pay again", async () => {
    const w = await world();
    await checkIn(pool, w.scope, w.sx, w.room, EARLY);
    await checkIn(pool, w.scope, w.sx, w.room, EARLY);
    await checkOut(pool, w.scope, w.sx, EARLY);
    expect((await checkIn(pool, w.scope, w.sx, w.room, EARLY)).ok).toBe(true);
    expect(await ledger(w.orgId)).toHaveLength(1);
  });

  it("09:00:00 UTC+7 pays nothing; a day first opened late stays unpaid on reopen", async () => {
    const w = await world();
    expect((await checkIn(pool, w.scope, w.sx, w.room, CUTOFF)).ok).toBe(true);
    expect(await ledger(w.orgId)).toHaveLength(0);
    const v = await world();
    await checkIn(pool, v.scope, v.sx, v.room, LATE);
    await checkOut(pool, v.scope, v.sx, LATE);
    await checkIn(pool, v.scope, v.sx, v.room, new Date(EARLY.getTime() + 0));
    expect(await ledger(v.orgId)).toHaveLength(0);
  });

  it("UTC+7 date edge: 17:01Z is the next work date; two early days give two rows", async () => {
    const w = await world();
    await checkIn(pool, w.scope, w.sx, w.room, new Date("2026-12-09T17:01:00.000Z"));
    expect((await ledger(w.orgId)).map((r) => r.ref)).toEqual(["2026-12-10"]);
    const v = await world();
    await checkIn(pool, v.scope, v.sx, v.room, EARLY);
    await checkOut(pool, v.scope, v.sx, EARLY);
    await checkIn(pool, v.scope, v.sx, v.room, new Date("2026-12-10T01:30:00.000Z"));
    expect((await ledger(v.orgId)).map((r) => r.ref)).toEqual(["2026-12-09", "2026-12-10"]);
  });

  it("two parallel check-ins give one presence row and one ledger row", async () => {
    const w = await world();
    await Promise.all([
      checkIn(pool, w.scope, w.sx, w.room, EARLY),
      checkIn(pool, w.scope, w.sx, w.room, EARLY),
    ]);
    expect(
      (await one("select count(*)::int as n from presence where member_id = $1", [w.x])).n,
    ).toBe(1);
    expect(await ledger(w.orgId)).toHaveLength(1);
  });
});

describe("early check-in (provider)", () => {
  const apply = (w: W, at: Date, now: Date) =>
    applyProviderCheckIn(
      pool,
      w.scope,
      { member: { kind: "sub", value: w.sx }, roomCode: "R" },
      at,
      now,
      "mock",
    );

  it("compares the provider time `at` (Blocking Q1 default)", async () => {
    const a = await world();
    expect(await apply(a, new Date("2026-12-09T01:50:00Z"), new Date("2026-12-09T01:55:00Z"))).toBe(
      "applied",
    );
    expect(await ledger(a.orgId)).toHaveLength(1);
    const b = await world();
    expect(await apply(b, new Date("2026-12-09T01:50:00Z"), new Date("2026-12-09T02:30:00Z"))).toBe(
      "applied",
    );
    expect((await ledger(b.orgId))[0]).toMatchObject({ ref: TODAY, source: "checkin_early" });
    const c = await world();
    expect(await apply(c, new Date("2026-12-09T02:05:00Z"), new Date("2026-12-09T02:30:00Z"))).toBe(
      "applied",
    );
    expect(await ledger(c.orgId)).toHaveLength(0);
  });

  it("skips pay nothing; provider then self the same day gives one row", async () => {
    const w = await world();
    await apply(w, EARLY, EARLY);
    expect(await apply(w, EARLY, EARLY)).toBe("skip_active");
    await checkIn(pool, w.scope, w.sx, w.room, EARLY);
    expect(await ledger(w.orgId)).toHaveLength(1);
    const v = await world();
    await pool.query("update members set status = 'deactivated' where id = $1", [v.x]);
    expect(await apply(v, EARLY, EARLY)).toBe("inactive_member");
    expect(await ledger(v.orgId)).toHaveLength(0);
    const u = await world();
    await checkIn(pool, u.scope, u.sx, u.room, LATE);
    await checkOut(pool, u.scope, u.sx, LATE);
    expect(await apply(u, EARLY, EARLY)).toBe("skip_today_row");
    expect(await ledger(u.orgId)).toHaveLength(0);
  });
});

describe("first check-in rule", () => {
  const ON = { checkin_on: true };
  const WORK_DATE_START = "2026-12-08T17:00:00.000Z";
  const apply = (w: W, at: Date, now: Date = at) =>
    applyProviderCheckIn(
      pool,
      w.scope,
      { member: { kind: "sub", value: w.sx }, roomCode: "R" },
      at,
      now,
      "mock",
    );
  const sources = (rows: { source: string }[]) => rows.map((r) => r.source).sort();

  it("(a) a late self check-in writes one checkin row with the work date only", async () => {
    const w = await world(ON);
    expect((await checkIn(pool, w.scope, w.sx, w.room, LATE)).ok).toBe(true);
    const rows = await ledger(w.orgId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      member_id: w.x,
      amount: 2,
      source: "checkin",
      ref: TODAY,
      reason: null,
      actor: "system",
    });
    expect(rows[0].created_at.toISOString()).toBe(WORK_DATE_START);
  });

  it("(b) an early self check-in writes checkin (2) and checkin_early (5), same ref and created_at", async () => {
    const w = await world(ON);
    await checkIn(pool, w.scope, w.sx, w.room, EARLY);
    const rows = await ledger(w.orgId);
    expect(sources(rows)).toEqual(["checkin", "checkin_early"]);
    expect(rows.map((r) => [r.source, r.amount, r.ref]).sort()).toEqual([
      ["checkin", 2, TODAY],
      ["checkin_early", 5, TODAY],
    ]);
    expect(new Set(rows.map((r) => r.created_at.toISOString()))).toEqual(
      new Set([WORK_DATE_START]),
    );
  });

  it("(c) a repeat, a reopen and a later check-in after checkout write nothing more", async () => {
    const w = await world(ON);
    await checkIn(pool, w.scope, w.sx, w.room, LATE);
    await checkIn(pool, w.scope, w.sx, w.room, LATE);
    await checkOut(pool, w.scope, w.sx, LATE);
    expect((await checkIn(pool, w.scope, w.sx, w.room, LATE)).ok).toBe(true);
    expect(await ledger(w.orgId)).toHaveLength(1);
  });

  it("(d) provider check-ins pay late and early; provider then self gives no extra row; an earlier work date pays nothing", async () => {
    const a = await world(ON);
    expect(await apply(a, new Date("2026-12-09T02:05:00Z"), new Date("2026-12-09T02:30:00Z"))).toBe(
      "applied",
    );
    expect(sources(await ledger(a.orgId))).toEqual(["checkin"]);
    const b = await world(ON);
    expect(await apply(b, new Date("2026-12-09T01:50:00Z"), new Date("2026-12-09T01:55:00Z"))).toBe(
      "applied",
    );
    expect(sources(await ledger(b.orgId))).toEqual(["checkin", "checkin_early"]);
    await checkIn(pool, b.scope, b.sx, b.room, EARLY);
    expect(await ledger(b.orgId)).toHaveLength(2);
    const c = await world(ON);
    expect(await apply(c, new Date("2026-12-08T03:00:00Z"), new Date("2026-12-09T02:30:00Z"))).toBe(
      "applied",
    );
    expect(await ledger(c.orgId)).toHaveLength(0);
  });

  it("(e) each rule pays on its own: early off, first on -> checkin only; first off (default) -> checkin_early only", async () => {
    const a = await world({ checkin_on: true, checkin_early_on: false });
    await checkIn(pool, a.scope, a.sx, a.room, EARLY);
    expect(sources(await ledger(a.orgId))).toEqual(["checkin"]);
    const b = await world();
    await checkIn(pool, b.scope, b.sx, b.room, EARLY);
    expect(sources(await ledger(b.orgId))).toEqual(["checkin_early"]);
  });

  it("(f) points disabled, or a deactivated member, earn nothing", async () => {
    const a = await world({ enabled: false, checkin_on: true });
    await checkIn(pool, a.scope, a.sx, a.room, EARLY);
    expect(await ledger(a.orgId)).toHaveLength(0);
    const b = await world(ON);
    await pool.query("update members set status = 'deactivated' where id = $1", [b.x]);
    expect(await apply(b, EARLY)).toBe("inactive_member");
    expect(await ledger(b.orgId)).toHaveLength(0);
  });

  it("(g) reversing the checkin row leaves checkin_early alone; each reverses once", async () => {
    const w = await world(ON);
    await checkIn(pool, w.scope, w.sx, w.room, EARLY);
    const rows = await ledger(w.orgId);
    const id = async (source: string) =>
      (
        await one("select id from points_ledger where org_id = $1 and source = $2", [
          w.orgId,
          source,
        ])
      ).id as string;
    const rev = (ledgerId: string) =>
      reversePoints(
        pool,
        w.scope,
        { sub: w.sz },
        { ledgerId, reason: "Mistake", requestId: randomUUID() },
      );
    expect(rows).toHaveLength(2);
    expect((await rev(await id("checkin"))).ok).toBe(true);
    const after = await pool.query(
      `select r.source from points_ledger l join points_ledger r on r.reverses = l.id where l.org_id = $1`,
      [w.orgId],
    );
    expect(after.rows).toHaveLength(1);
    const early = await id("checkin_early");
    expect(
      (await one("select count(*)::int as n from points_ledger where reverses = $1", [early])).n,
    ).toBe(0);
    expect((await rev(early)).ok).toBe(true);
    expect((await rev(early)).ok).toBe(false);
  });

  it("(h) turning the rule on pays no past day: the next check-in the same day is a reopen", async () => {
    const w = await world(false);
    await checkIn(pool, w.scope, w.sx, w.room, LATE);
    await pointsOn(w.orgId, ON);
    await checkOut(pool, w.scope, w.sx, LATE);
    await checkIn(pool, w.scope, w.sx, w.room, LATE);
    expect(await ledger(w.orgId)).toHaveLength(0);
  });

  it("(i) the rule on in org A pays nothing in org B", async () => {
    const a = await world(ON);
    const b = await world();
    await checkIn(pool, a.scope, a.sx, a.room, LATE);
    await checkIn(pool, b.scope, b.sx, b.room, LATE);
    expect(sources(await ledger(a.orgId))).toEqual(["checkin"]);
    expect(await ledger(b.orgId)).toHaveLength(0);
  });
});

describe("on-time return", () => {
  it("start day = expiry day pays the holder once, ref = handoff id, even if confirmed days later", async () => {
    const w = await world({ device_return_on_time_points: 7 });
    const { h } = await heldReturn(w, "2026-12-09", "2026-12-09T10:00:00Z");
    expect((await confirmReturn(w, h)).ok).toBe(true);
    const rows = await ledger(w.orgId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      member_id: w.x,
      amount: 7,
      source: "device_return_on_time",
      ref: h,
    });
  });

  it("a late start, no expiry, a take-back and a transfer pay nothing", async () => {
    const w = await world();
    const late = await heldReturn(w, "2026-12-09", "2026-12-09T17:30:00Z");
    await confirmReturn(w, late.h);
    const none = await heldReturn(w, null, "2026-12-09T10:00:00Z");
    await confirmReturn(w, none.h);
    const tb = await addDevice(pool, w.orgId, w.x, null, "secondary");
    await pool.query("update devices set holding_expires_on = '2027-01-01' where id = $1", [tb]);
    expect((await takeBack(pool, w.scope, w.sz, "admin", tb)).ok).toBe(true);
    const td = await addDevice(pool, w.orgId, w.x, null, "secondary");
    await pool.query("update devices set holding_expires_on = '2027-01-01' where id = $1", [td]);
    const y = await addMember(pool, w.orgId);
    const t = await addTransfer(pool, w.orgId, td, w.x, y);
    expect((await confirmHandoff(pool, w.scope, await subOf(y), "user", t, TODAY)).ok).toBe(true);
    expect(await ledger(w.orgId)).toHaveLength(0);
  });

  it("an approved extension counts as the expiry in force", async () => {
    const w = await world();
    const d = await addDevice(pool, w.orgId, w.x, null, "secondary");
    await pool.query("update devices set holding_expires_on = '2026-12-09' where id = $1", [d]);
    const s = await startExtension(pool, w.scope, w.sx, "user", d, {
      kind: "extension",
      newExpiresOn: "2026-12-20",
      note: null,
    });
    expect(s.ok).toBe(true);
    expect(
      (await confirmHandoff(pool, w.scope, w.sz, "manager", s.ok ? s.value.id : "", TODAY)).ok,
    ).toBe(true);
    const h = await addHandoff(pool, w.orgId, d, w.x, "pending");
    await pool.query(
      "update device_handoffs set created_at = '2026-12-15T05:00:00Z' where id = $1",
      [h],
    );
    await confirmReturn(w, h);
    expect(await ledger(w.orgId)).toHaveLength(1);
  });

  it("a Manager-started return pays the holder (Blocking Q2 default)", async () => {
    const w = await world();
    const { h } = await heldReturn(w, "2026-12-09", "2026-12-09T05:00:00Z", w.z);
    await confirmReturn(w, h);
    expect((await ledger(w.orgId))[0]).toMatchObject({ member_id: w.x });
  });

  it("confirming twice gives 409 and one row; a holder deactivated after the start is confirmed but unpaid", async () => {
    const w = await world();
    const { h } = await heldReturn(w, "2026-12-09", "2026-12-09T05:00:00Z");
    await confirmReturn(w, h);
    expect(await confirmReturn(w, h)).toMatchObject({
      ok: false,
      status: 409,
      code: "handoff_not_pending",
    });
    expect(await ledger(w.orgId)).toHaveLength(1);
    const v = await world();
    const r = await heldReturn(v, "2026-12-09", "2026-12-09T05:00:00Z");
    await pool.query("update members set status = 'deactivated' where id = $1", [v.x]);
    expect((await confirmReturn(v, r.h)).ok).toBe(true);
    expect(await ledger(v.orgId)).toHaveLength(0);
  });

  it("deadlock regression: confirm and deactivate of the holder, both waiting on the device lock", async () => {
    const w = await world();
    const { d, h } = await heldReturn(w, "2026-12-09", "2026-12-09T05:00:00Z");
    const raw = await pool.connect();
    try {
      await raw.query("begin");
      await raw.query("select id from devices where id = $1 for update", [d]);
      const confirm = confirmReturn(w, h);
      expect(await waitForLockWait(pool, 5000)).toBe(true);
      const deact = deactivateMember(pool, w.scope, w.sz, w.x, true);
      await new Promise((r) => setTimeout(r, 300));
      await raw.query("commit");
      const [a, b] = await Promise.all([confirm, deact]);
      expect(a.ok).toBe(true);
      expect(b.ok).toBe(true);
      expect(await ledger(w.orgId)).toHaveLength(1);
    } finally {
      raw.release();
    }
  });
});

describe("profile complete", () => {
  async function pixelLook(orgId: string): Promise<PixelLookV2> {
    const pick = async (table: string, key: string, val: string) =>
      (await one(`select id from ${table} where org_id = $1 and ${key} = $2`, [orgId, val]))
        .id as string;
    return {
      skin: await pick("character_colours", "builtin_key", "skin.1"),
      hair: await pick("character_colours", "builtin_key", "hair.2"),
      style: await pick("character_hair_styles", "style_key", "4"),
      shirt: await pick("character_colours", "builtin_key", "shirt.3"),
      pants: await pick("character_colours", "builtin_key", "pants.1"),
    } as PixelLookV2;
  }
  async function pw(on: boolean | Record<string, unknown> = true) {
    const o = newOrg();
    const sub = randomUUID();
    await getOrCreateMember(pool, o.scope, { sub, email: "an@simap.example" });
    if (on) await pointsOn(o.orgId, on === true ? {} : on);
    const id = (await one("select id from members where org_id = $1 and sub = $2", [o.orgId, sub]))
      .id as string;
    return {
      ...o,
      sub,
      id,
      who: { sub, email: "an@simap.example" },
      look: await pixelLook(o.orgId),
    };
  }
  type P = Awaited<ReturnType<typeof pw>>;
  const name = (p: P) => setOwnDisplayName(pool, p.scope, p.who, "An Nguyen");
  const look = (p: P) => saveOwnLook(pool, p.scope, p.sub, p.look);
  const photo = (p: P) =>
    pool.query("update members set photo_drive_file_id = 'file_abcdefghij' where id = $1", [p.id]);
  const rawOn = (p: P) => ledger(p.orgId);

  it("one or two parts alone pay nothing", async () => {
    const a = await pw();
    await name(a);
    expect(await rawOn(a)).toHaveLength(0);
    const b = await pw();
    await look(b);
    await photo(b);
    expect(await rawOn(b)).toHaveLength(0);
  });

  it("the last part in any order pays once, ref profile, actor system", async () => {
    const orders: ((p: P) => Promise<unknown>)[][] = [
      [photo, look, name],
      [name, photo, look],
      [look, name, photo],
    ];
    for (const order of orders) {
      const p = await pw();
      for (const step of order) await step(p);
      // the photo part is a raw column write, so the check runs on the next own save
      await name(p);
      await look(p);
      const rows = await rawOn(p);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        member_id: p.id,
        source: "profile_complete",
        ref: "profile",
        actor: "system",
        reason: null,
      });
    }
  });

  it("a no-op name save of a complete profile pays after points are switched on (OQ-140)", async () => {
    const p = await pw(false);
    await name(p);
    await look(p);
    await photo(p);
    await name(p);
    expect(await rawOn(p)).toHaveLength(0);
    await pointsOn(p.orgId);
    await name(p);
    expect(await rawOn(p)).toHaveLength(1);
  });

  it("checkOwnProfileComplete pays once, is idempotent, ignores an incomplete profile and an unknown sub", async () => {
    const p = await pw();
    await checkOwnProfileComplete(pool, p.scope, p.sub);
    expect(await rawOn(p)).toHaveLength(0);
    await pool.query(
      "update members set profile_confirmed_at = now(), photo_drive_file_id = 'file_abcdefghij', pixel_look_v2 = '{}'::jsonb where id = $1",
      [p.id],
    );
    await checkOwnProfileComplete(pool, p.scope, p.sub);
    await checkOwnProfileComplete(pool, p.scope, p.sub);
    expect(await rawOn(p)).toHaveLength(1);
    await expect(checkOwnProfileComplete(pool, p.scope, randomUUID())).resolves.toBeUndefined();
    expect(await rawOn(p)).toHaveLength(1);
  });

  it("paid, then reset look and save again: still one row", async () => {
    const p = await pw();
    await photo(p);
    await name(p);
    await look(p);
    expect(await rawOn(p)).toHaveLength(1);
    expect((await resetOwnLook(pool, p.scope, p.sub)).ok).toBe(true);
    expect((await getOwnLook(pool, p.scope, p.sub)).ok).toBe(true);
    await look(p);
    expect(await rawOn(p)).toHaveLength(1);
  });
});

describe("common", () => {
  type Hook = {
    name: string;
    rule: string;
    run: (w: W) => Promise<unknown>;
  };
  const hooks: Hook[] = [
    {
      name: "check-in",
      rule: "checkin_early_on",
      run: (w) => checkIn(pool, w.scope, w.sx, w.room, EARLY),
    },
    {
      name: "return",
      rule: "device_return_on_time_on",
      run: async (w) => {
        const { h } = await heldReturn(w, "2026-12-09", "2026-12-09T05:00:00Z");
        return confirmReturn(w, h);
      },
    },
    {
      name: "profile",
      rule: "profile_complete_on",
      run: async (w) => {
        await pool.query(
          "update members set profile_confirmed_at = now(), photo_drive_file_id = 'file_abcdefghij', pixel_look_v2 = '{}'::jsonb where id = $1",
          [w.x],
        );
        return checkOwnProfileComplete(pool, w.scope, w.sx);
      },
    },
  ];

  const setups: [string, (w: W, rule: string) => Promise<void>][] = [
    ["no settings row", async () => {}],
    ["enabled false", async (w) => void (await pointsOn(w.orgId, { enabled: false }))],
    ["rule off", async (w, rule) => void (await pointsOn(w.orgId, { [rule]: false }))],
    [
      "left org",
      async (w) => {
        await pointsOn(w.orgId);
        await pool.query("update members set left_org_at = now() where id = $1", [w.x]);
      },
    ],
    [
      "removal pending",
      async (w) => {
        await pointsOn(w.orgId);
        await pool.query("update members set removal_requested_at = now() where id = $1", [w.x]);
      },
    ],
  ];

  for (const hook of hooks) {
    for (const [label, setup] of setups) {
      it(`${hook.name}: ${label} -> no row`, async () => {
        const w = await world(false);
        await setup(w, hook.rule);
        await hook.run(w);
        expect(await ledger(w.orgId)).toHaveLength(0);
      });
    }
  }

  it("audit rows and notifications are identical with points on and off; no points.* audit action", async () => {
    const shape = async (w: W) => ({
      audit: (
        await pool.query(
          "select action, count(*)::int as n from audit_log where org_id = $1 group by action order by action",
          [w.orgId],
        )
      ).rows,
      notes: (
        await pool.query(
          "select kind, count(*)::int as n from notifications where org_id = $1 group by kind order by kind",
          [w.orgId],
        )
      ).rows,
    });
    for (const hook of hooks) {
      const on = await world(true);
      const off = await world(false);
      await hook.run(on);
      await hook.run(off);
      const a = await shape(on);
      expect(a).toEqual(await shape(off));
      expect(a.audit.some((r: { action: string }) => r.action.startsWith("points."))).toBe(false);
      expect((await ledger(on.orgId)).length).toBe(1);
    }
  });

  it("another org's scope with an org A member id pays nothing in either org", async () => {
    const a = await world();
    const b = newOrg();
    await pointsOn(b.orgId);
    const r = await pool.connect();
    try {
      await r.query("begin");
      expect(
        await grantAuto(r, b.scope, { memberId: a.x, source: "profile_complete", ref: "profile" }),
      ).toBe(false);
      await r.query("commit");
    } finally {
      r.release();
    }
    expect(await ledger(a.orgId)).toHaveLength(0);
    expect(await ledger(b.orgId)).toHaveLength(0);
  });
});

describe("responses unchanged", () => {
  const norm = (v: unknown) =>
    JSON.stringify(v)
      .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "<id>")
      .replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "<t>")
      .replace(/R-\d+|INV[\w-]*/g, "<n>");

  it("checkIn, applyProviderCheckIn and confirmHandoff return the same with points on and off", async () => {
    const run = async (on: boolean) => {
      const w = await world(on);
      const a = await checkIn(pool, w.scope, w.sx, w.room, EARLY);
      const { h } = await heldReturn(w, "2026-12-09", "2026-12-09T05:00:00Z");
      const c = await confirmReturn(w, h);
      const v = await world(on);
      const b = await applyProviderCheckIn(
        pool,
        v.scope,
        { member: { kind: "sub", value: v.sx }, roomCode: "R" },
        EARLY,
        EARLY,
        "mock",
      );
      return norm({ a, b, c });
    };
    expect(await run(true)).toBe(await run(false));
  });
});

describe("savepoint", () => {
  it("a real failing ledger insert leaves the check-in committed and logs once", async () => {
    const w = await world();
    const wrapped = {
      query: pool.query.bind(pool),
      connect: async () => {
        const c = await pool.connect();
        return {
          query: (t: string, v?: unknown[]) =>
            t.includes("insert into points_ledger")
              ? c.query(
                  "insert into points_ledger (org_id, member_id, amount, source, ref, actor) values ($1, $2, 0, 'checkin_early', 'x', 'system')",
                  [w.orgId, w.x],
                )
              : c.query(t, v),
          release: () => c.release(),
        };
      },
    };
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await checkIn(wrapped as never, w.scope, w.sx, w.room, EARLY);
    expect(r.ok).toBe(true);
    expect(
      (await one("select count(*)::int as n from presence where member_id = $1", [w.x])).n,
    ).toBe(1);
    expect(await ledger(w.orgId)).toHaveLength(0);
    expect(log).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(log.mock.calls[0]![0]))).toMatchObject({
      event: "points_auto_failed",
      code: "23514",
    });
    log.mockRestore();
  });
});
