import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  addMember,
  addRoom,
  assertTestDb,
  newOrg,
  testPool,
  waitForLockWait,
} from "@/test/db/fixtures";

// SIM-290: the tug-of-war schema (GAM-18, GAM-20, GAM-22).

let pool: pg.Pool;

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

type Q = Pick<pg.Pool, "query">;
type PgError = { code?: string; constraint?: string };

async function expectRefused(p: Promise<unknown>, code: string, constraint: string) {
  const e = await p.then(
    () => null,
    (err) => err as PgError,
  );
  expect(e, "statement was accepted").not.toBeNull();
  expect([e!.code, e!.constraint]).toEqual([code, constraint]);
}

/** One org with three members and two rooms. */
async function setup() {
  const { orgId } = newOrg();
  const members: string[] = [];
  for (let i = 0; i < 3; i++) members.push(await addMember(pool, orgId));
  const rooms = [await addRoom(pool, orgId, "R1"), await addRoom(pool, orgId, "R2")] as const;
  return { orgId, members: members as [string, string, string], rooms };
}

type Row = Record<string, unknown>;

/** Wednesday 2026-12-16 10:00 UTC+7; its week starts on Monday 2026-12-14. */
const START = Date.parse("2026-12-16T03:00:00.000Z");
const at = (ms: number) => new Date(START + ms);
const MATCH_MS = 18_000;
const RESULT_MS = 138_000;

/** Inserts a running play (unless overridden) and returns its id. */
async function play(
  orgId: string,
  roomId: string,
  memberId: string,
  extra: Row = {},
  q: Q = pool,
): Promise<string> {
  const row: Row = {
    id: randomUUID(),
    org_id: orgId,
    room_id: roomId,
    tile_x: 1,
    tile_y: 1,
    member_id: memberId,
    opponent: 1,
    week: "2026-12-14",
    fee: 50,
    reward: 50,
    rules_version: 1,
    seed: 7,
    request_id: randomUUID(),
    started_at: at(0),
    match_ends_at: at(MATCH_MS),
    result_until: at(RESULT_MS),
    ...extra,
  };
  const cols = Object.keys(row);
  await q.query(
    `insert into tug_plays (${cols.join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")})`,
    Object.values(row),
  );
  return row.id as string;
}

async function update(id: string, set: Row, q: Q = pool) {
  const cols = Object.keys(set);
  return q.query(
    `update tug_plays set ${cols.map((c, i) => `${c} = $${i + 2}`).join(", ")} where id = $1`,
    [id, ...Object.values(set)],
  );
}

const result = (status: "won" | "lost", extra: Row = {}): Row => ({
  status,
  hold: false,
  input: [1, 2],
  ended_at: at(MATCH_MS),
  ...extra,
});
const paidWin = () => result("won", { reward_paid: true });
const gaveUp = () => ({ status: "unfinished", ended_at: at(MATCH_MS) });

const LIVE = "tug_plays_org_member_live_key";
const PAID = "tug_plays_org_member_week_paid_key";
const FIXED = "tug_plays_fixed";
const STATE = "tug_plays_state_check";
const RESULT = "tug_plays_result_check";
const INPUT = "tug_plays_input_check";

describe("tug_plays unique rules (db)", () => {
  it("one paid win per member, opponent and week", async () => {
    const s = await setup();
    const [a, b] = s.members;
    const [r1] = s.rooms;
    const first = await play(s.orgId, r1, a);
    await update(first, paidWin());

    const second = await play(s.orgId, r1, a);
    await expectRefused(update(second, paidWin()), "23505", PAID);
    await update(second, result("won"));

    await update(await play(s.orgId, r1, a, { opponent: 2 }), paidWin());
    const nextWeek = {
      week: "2026-12-21",
      started_at: at(7 * 86_400_000),
      match_ends_at: at(7 * 86_400_000 + MATCH_MS),
      result_until: at(7 * 86_400_000 + RESULT_MS),
    };
    await update(await play(s.orgId, r1, a, nextWeek), {
      ...paidWin(),
      ended_at: nextWeek.match_ends_at,
    });
    await update(await play(s.orgId, r1, b), paidWin());
    const other = await setup();
    await update(await play(other.orgId, other.rooms[0], other.members[0]), paidWin());
  });

  it("one running play per member", async () => {
    const s = await setup();
    const [a] = s.members;
    const [r1, r2] = s.rooms;
    let id = await play(s.orgId, r1, a);
    await expectRefused(play(s.orgId, r1, a, { tile_x: 5 }), "23505", LIVE);
    await expectRefused(play(s.orgId, r2, a), "23505", LIVE);
    for (const end of [result("won"), result("lost"), gaveUp()]) {
      await update(id, end);
      id = await play(s.orgId, r2, a);
    }
    const other = await setup();
    await play(other.orgId, other.rooms[0], other.members[0]);
  });

  it("parallel starts of one member", async () => {
    const s = await setup();
    const [a, b] = s.members;
    const [r1, r2] = s.rooms;
    for (const [member, end] of [
      [a, "commit"],
      [b, "rollback"],
    ] as const) {
      const c1 = await pool.connect();
      const c2 = await pool.connect();
      try {
        await c1.query("begin");
        await c2.query("begin");
        await play(s.orgId, r1, member, {}, c1);
        const second = play(s.orgId, r2, member, {}, c2).then(
          () => null,
          (e) => e as PgError,
        );
        expect(await waitForLockWait(pool, 5000)).toBe(true);
        await c1.query(end);
        const err = await second;
        expect([err?.code, err?.constraint]).toEqual(
          end === "commit" ? ["23505", LIVE] : [undefined, undefined],
        );
        await c2.query(end === "commit" ? "rollback" : "commit");
      } finally {
        c1.release();
        c2.release();
      }
    }
    const { rows } = await pool.query(
      "select count(*)::int as n from tug_plays where org_id = $1",
      [s.orgId],
    );
    expect(rows[0].n).toBe(2);
  });

  it("the machine is not a database rule", async () => {
    // Plan decision 1: SIM-293 holds one player per machine with a lock; a late result must still pay.
    const s = await setup();
    const [a, b] = s.members;
    const [r1] = s.rooms;
    const first = await play(s.orgId, r1, a);
    await play(s.orgId, r1, b);
    await update(first, paidWin());
  });
});

describe("tug_plays checks (db)", () => {
  it("week", async () => {
    const s = await setup();
    const [a] = s.members;
    const [r1] = s.rooms;
    const starting = (iso: string, week: string) => {
      const t = Date.parse(iso);
      return play(s.orgId, r1, a, {
        week,
        started_at: new Date(t),
        match_ends_at: new Date(t + MATCH_MS),
        result_until: new Date(t + RESULT_MS),
      });
    };
    const check = "tug_plays_week_check";
    // Sunday 23:59:59 and Monday 00:00:00 UTC+7.
    const sunday = "2026-12-20T16:59:59.000Z";
    const monday = "2026-12-20T17:00:00.000Z";
    await expectRefused(starting(sunday, "2026-12-21"), "23514", check);
    await expectRefused(starting(monday, "2026-12-14"), "23514", check);
    await expectRefused(starting(monday, "2026-12-22"), "23514", check);
    const id = await starting(sunday, "2026-12-14");
    await update(id, { status: "unfinished", ended_at: new Date(Date.parse(sunday) + MATCH_MS) });
    await starting(monday, "2026-12-21");
  });

  it("state", async () => {
    const s = await setup();
    const [a] = s.members;
    const [r1] = s.rooms;
    let id = await play(s.orgId, r1, a);
    const bad = (set: Row) => expectRefused(update(id, set), "23514", STATE);
    await bad({ status: "open", ended_at: at(MATCH_MS) });
    await bad({ ended_at: at(MATCH_MS) });
    await bad({ status: "unfinished" });
    await bad(result("won", { ended_at: null }));
    await bad(result("lost", { ended_at: at(-1) }));
    await bad(result("won", { ended_at: at(RESULT_MS + 1) }));
    await bad({ status: "unfinished", ended_at: at(MATCH_MS - 1) });
    for (const set of [result("lost", { reward_paid: true }), { reward_paid: true }]) {
      await expectRefused(update(id, set), "23514", "tug_plays_paid_check");
    }
    await expectRefused(
      update(id, { ...gaveUp(), reward_paid: true }),
      "23514",
      "tug_plays_paid_check",
    );
    await update(id, result("won", { ended_at: at(RESULT_MS) }));
    id = await play(s.orgId, r1, a);
    await update(id, gaveUp());
  });

  it("result and input", async () => {
    const s = await setup();
    const [a] = s.members;
    const [r1] = s.rooms;
    let id = await play(s.orgId, r1, a);
    const bad = (set: Row, constraint: string) =>
      expectRefused(update(id, set), "23514", constraint);
    for (const status of ["won", "lost"] as const) {
      await bad(result(status, { hold: null }), RESULT);
      await bad(result(status, { input: null }), RESULT);
    }
    await bad({ ...gaveUp(), hold: true }, RESULT);
    await bad({ ...gaveUp(), input: [] }, RESULT);
    await bad(result("lost", { input: Array(1001).fill(1) }), INPUT);
    await bad(result("lost", { input: [1, null] }), INPUT);
    await bad(result("lost", { input: [-1] }), INPUT);
    await bad(
      result("lost", {
        input: [
          [1, 2],
          [3, 4],
        ],
      }),
      INPUT,
    );
    await bad(result("lost", { input: "[0:1]={1,2}" }), INPUT);
    await update(id, result("lost", { input: [] }));
    id = await play(s.orgId, r1, a);
    await update(id, result("lost", { input: Array(1000).fill(1) }));
  });

  it("setup ranges", async () => {
    const s = await setup();
    const [a] = s.members;
    const [r1] = s.rooms;
    const bad = (extra: Row, constraint: string) =>
      expectRefused(play(s.orgId, r1, a, extra), "23514", `tug_plays_${constraint}_check`);
    await bad({ opponent: 0 }, "opponent");
    await bad({ opponent: 6 }, "opponent");
    await bad({ tile_x: -1 }, "tile");
    await bad({ tile_y: -1 }, "tile");
    await bad({ fee: 0 }, "amounts");
    await bad({ reward: 0 }, "amounts");
    await bad({ rules_version: 0 }, "setup");
    await bad({ seed: -1 }, "setup");
    await bad({ seed: 4_294_967_296 }, "setup");
    await bad({ match_ends_at: at(0) }, "times");
    await bad({ result_until: at(MATCH_MS - 1) }, "times");
    for (const seed of [0, 4_294_967_295]) {
      await update(await play(s.orgId, r1, a, { seed }), gaveUp());
    }
  });
});

describe("tug_plays guard and keys (db)", () => {
  it("guard", async () => {
    const s = await setup();
    const [a, b] = s.members;
    const [r1, r2] = s.rooms;
    const id = await play(s.orgId, r1, a);
    // Each passes every check, so the guard is what refuses it. `org_id` moves with a member of that org (FK).
    const other = await setup();
    for (const set of [
      { id: randomUUID() },
      { org_id: other.orgId, member_id: other.members[0] },
      { room_id: r2 },
      { tile_x: 2 },
      { tile_y: 2 },
      { member_id: b },
      { opponent: 2 },
      { fee: 1 },
      { reward: 100 },
      { rules_version: 2 },
      { seed: 8 },
      { request_id: randomUUID() },
      { started_at: at(1) },
      { match_ends_at: at(MATCH_MS + 1) },
      { result_until: at(RESULT_MS + 1) },
    ]) {
      await expectRefused(update(id, set), "55000", FIXED);
    }
    // `week` cannot change alone (its check), so it moves with a start in the next week.
    await expectRefused(
      update(id, {
        week: "2026-12-21",
        started_at: at(7 * 86_400_000),
        match_ends_at: at(7 * 86_400_000 + MATCH_MS),
        result_until: at(7 * 86_400_000 + RESULT_MS),
      }),
      "55000",
      FIXED,
    );
    await update(id, result("lost"));
    for (const set of [paidWin(), result("lost", { input: [3, 4] }), { hold: true }]) {
      await expectRefused(update(id, set), "55000", FIXED);
    }
    await expectRefused(play(s.orgId, r1, a, result("lost")), "55000", FIXED);
    await expectRefused(play(s.orgId, r1, a, gaveUp()), "55000", FIXED);
  });

  it("delete and truncate (in a rolled-back transaction) are refused", async () => {
    const s = await setup();
    const [a, b] = s.members;
    const [r1] = s.rooms;
    const won = await play(s.orgId, r1, a);
    await update(won, paidWin());
    const running = await play(s.orgId, r1, b);
    for (const id of [won, running]) {
      await expectRefused(pool.query("delete from tug_plays where id = $1", [id]), "55000", FIXED);
    }
    const c = await pool.connect();
    try {
      await c.query("begin");
      await expectRefused(c.query("truncate tug_plays"), "55000", FIXED);
    } finally {
      await c.query("rollback");
      c.release();
    }
    const { rows } = await pool.query(
      "select count(*)::int as n from tug_plays where org_id = $1",
      [s.orgId],
    );
    expect(rows[0].n).toBe(2);
  });

  it("request id, org scope, room", async () => {
    const s = await setup();
    const [a, b] = s.members;
    const [r1] = s.rooms;
    const request_id = randomUUID();
    const id = await play(s.orgId, r1, a, { request_id });
    await update(id, gaveUp());
    await expectRefused(play(s.orgId, r1, a, { request_id }), "23505", "tug_plays_request_key");
    await play(s.orgId, r1, b, { request_id });
    const other = await setup();
    await expectRefused(play(s.orgId, r1, other.members[0]), "23503", "tug_plays_member_fkey");
    await pool.query("delete from rooms where id = $1", [r1]);
    const { rows } = await pool.query("select room_id from tug_plays where id = $1", [id]);
    expect(rows).toEqual([{ room_id: r1 }]);
  });

  it("settings: off by default", async () => {
    const { orgId } = newOrg();
    const { rows } = await pool.query(
      "insert into tug_settings (org_id) values ($1) returning enabled",
      [orgId],
    );
    expect(rows).toEqual([{ enabled: false }]);
  });
});
