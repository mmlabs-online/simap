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

// SIM-260: the pet battle schema (GAM-08, GAM-09 *One at a time*, GAM-12).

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

type Fighter = { id: string; petId: string };

async function fighter(orgId: string): Promise<Fighter> {
  const id = await addMember(pool, orgId);
  const { rows } = await pool.query(
    "select id from wardrobe_items where org_id = $1 and slot = 'pet' limit 1",
    [orgId],
  );
  return { id, petId: rows[0].id };
}

/** One org with four fighters and three rooms; the members insert trigger seeds the pets. */
async function setup() {
  const { orgId } = newOrg();
  const [a, b, c, d] = [
    await fighter(orgId),
    await fighter(orgId),
    await fighter(orgId),
    await fighter(orgId),
  ];
  const rooms = [
    await addRoom(pool, orgId, "R1"),
    await addRoom(pool, orgId, "R2"),
    await addRoom(pool, orgId, "R3"),
  ] as const;
  return { orgId, a, b, c, d, rooms };
}

async function insertRow(table: string, row: Record<string, unknown>, q: Q = pool) {
  const cols = Object.keys(row);
  return q.query(
    `insert into ${table} (${cols.join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")})`,
    Object.values(row),
  );
}

/** Inserts an open challenge (unless overridden) and returns its id. */
async function open(
  orgId: string,
  roomId: string,
  f: Fighter,
  extra: Record<string, unknown> = {},
  q: Q = pool,
): Promise<string> {
  const id = randomUUID();
  await insertRow(
    "pet_battles",
    {
      id,
      org_id: orgId,
      room_id: roomId,
      challenger_id: f.id,
      challenger_pet_id: f.petId,
      stake: 10,
      open_request_id: randomUUID(),
      ...extra,
    },
    q,
  );
  return id;
}

const running = (f: Fighter) => ({
  status: "running",
  opponent_id: f.id,
  opponent_pet_id: f.petId,
  accept_request_id: randomUUID(),
  started_at: new Date(),
});

async function update(id: string, set: Record<string, unknown>, q: Q = pool) {
  const cols = Object.keys(set);
  return q.query(
    `update pet_battles set ${cols.map((c, i) => `${c} = $${i + 2}`).join(", ")} where id = $1`,
    [id, ...Object.values(set)],
  );
}

const accept = (id: string, f: Fighter, q: Q = pool) => update(id, running(f), q);

/** Ends a match in one of the three ways. */
async function end(id: string, status: "cancelled" | "expired" | "finished") {
  await update(id, {
    status,
    ended_at: new Date(),
    ...(status === "finished" ? { outcome: "draw" } : {}),
  });
}

const slots = async (orgId: string) =>
  (await pool.query("select member_id from pet_battle_fighters where org_id = $1", [orgId])).rows
    .map((r) => r.member_id as string)
    .sort();

const ROOM_KEY = "pet_battles_org_room_live_key";
const MEMBER_KEY = "pet_battle_fighters_pkey";

describe("one live match per room (db)", () => {
  it("one live match per room", async () => {
    const s = await setup();
    const [r1, r2] = s.rooms;
    let live = await open(s.orgId, r1, s.a);
    await expectRefused(open(s.orgId, r1, s.b), "23505", ROOM_KEY);
    await open(s.orgId, r2, s.b);
    const other = await setup();
    await open(other.orgId, r1, other.a);
    for (const status of ["cancelled", "expired"] as const) {
      await end(live, status);
      live = await open(s.orgId, r1, s.a);
    }
    await accept(live, s.c);
    await expectRefused(open(s.orgId, r1, s.d), "23505", ROOM_KEY);
    await end(live, "finished");
    await open(s.orgId, r1, s.d);
  });
});

describe("one live match per member (db)", () => {
  it("one live match per member: all four role crossings", async () => {
    const s = await setup();
    const [r1, r2, r3] = s.rooms;
    const first = await open(s.orgId, r1, s.a);
    await accept(first, s.b);
    expect(await slots(s.orgId)).toEqual([s.a.id, s.b.id].sort());
    for (const busy of [s.a, s.b]) {
      await expectRefused(open(s.orgId, r2, busy), "23505", MEMBER_KEY);
    }
    const second = await open(s.orgId, r2, s.c);
    for (const busy of [s.a, s.b]) {
      await expectRefused(accept(second, busy), "23505", MEMBER_KEY);
      await expectRefused(open(s.orgId, r3, s.d, running(busy)), "23505", MEMBER_KEY);
    }
    await end(first, "finished");
    expect(await slots(s.orgId)).toEqual([s.c.id]);
    await accept(second, s.a);
    await open(s.orgId, r3, s.b);
    expect(await slots(s.orgId)).toEqual([s.a.id, s.b.id, s.c.id].sort());
  });

  /** `second` waits on `first`'s uncommitted slot and fails once `first` commits. */
  async function race(first: (q: Q) => Promise<unknown>, second: (q: Q) => Promise<unknown>) {
    const c1 = await pool.connect();
    const c2 = await pool.connect();
    try {
      await c1.query("begin");
      await c2.query("begin");
      await first(c1);
      const p = second(c2).then(
        () => null,
        (e) => e as PgError,
      );
      expect(await waitForLockWait(pool, 5000)).toBe(true);
      await c1.query("commit");
      const err = await p;
      expect([err?.code, err?.constraint]).toEqual(["23505", MEMBER_KEY]);
      await c2.query("rollback");
    } finally {
      c1.release();
      c2.release();
    }
  }

  it("parallel transactions", async () => {
    const s = await setup();
    const [r1, r2] = s.rooms;
    await race(
      (q) => open(s.orgId, r1, s.a, {}, q),
      (q) => open(s.orgId, r2, s.a, {}, q),
    );
    const t = await setup();
    const one = await open(t.orgId, t.rooms[0], t.a);
    const two = await open(t.orgId, t.rooms[1], t.b);
    await race(
      (q) => accept(one, t.c, q),
      (q) => accept(two, t.c, q),
    );
  });
});

describe("pet_battles checks (db)", () => {
  it("challenger = opponent", async () => {
    const s = await setup();
    const [r1, r2] = s.rooms;
    await expectRefused(
      open(s.orgId, r1, s.a, running(s.a)),
      "23514",
      "pet_battles_not_self_check",
    );
    const id = await open(s.orgId, r2, s.a);
    await expectRefused(accept(id, s.a), "23514", "pet_battles_not_self_check");
  });

  it("state, outcome and winner checks", async () => {
    const s = await setup();
    const r1 = s.rooms[0];
    const bad = (extra: Record<string, unknown>, constraint: string) =>
      expectRefused(open(s.orgId, r1, s.a, extra), "23514", constraint);
    const done = { ...running(s.b), status: "finished", ended_at: new Date() };
    await bad({ opponent_id: s.b.id }, "pet_battles_state_check");
    await bad({ ...running(s.b), opponent_pet_id: null }, "pet_battles_state_check");
    await bad(done, "pet_battles_outcome_check");
    await bad({ ...done, outcome: "win" }, "pet_battles_outcome_check");
    await bad({ ...done, outcome: "draw", winner_id: s.a.id }, "pet_battles_outcome_check");
    await bad({ outcome: "draw" }, "pet_battles_outcome_check");
    await bad({ ...done, outcome: "win", winner_id: s.c.id }, "pet_battles_winner_check");
    await bad({ ended_at: new Date() }, "pet_battles_ended_check");
    await bad({ status: "cancelled" }, "pet_battles_ended_check");
    await bad({ stake: 0 }, "pet_battles_stake_check");
    await bad({ stake: 1001 }, "pet_battles_stake_check");
    await open(s.orgId, r1, s.a, { ...done, outcome: "forfeit", winner_id: s.b.id });
    expect(await slots(s.orgId)).toEqual([]);
  });

  it("ended rows and fighters are fixed", async () => {
    const s = await setup();
    const [r1, r2] = s.rooms;
    const fixed = "pet_battles_fighters_fixed";
    const ended = await open(s.orgId, r1, s.a);
    await end(ended, "cancelled");
    await expectRefused(update(ended, { stake: 5 }), "55000", fixed);
    const live = await open(s.orgId, r2, s.a);
    await expectRefused(update(live, { challenger_id: s.b.id }), "55000", fixed);
    await accept(live, s.b);
    await expectRefused(update(live, { opponent_id: s.c.id }), "55000", fixed);
  });
});

describe("pet_battle_rounds (db)", () => {
  it("rounds", async () => {
    const s = await setup();
    const id = await open(s.orgId, s.rooms[0], s.a, running(s.b));
    const round = (extra: Record<string, unknown>) =>
      insertRow("pet_battle_rounds", {
        org_id: s.orgId,
        match_id: id,
        round_no: 1,
        deadline_at: new Date(),
        ...extra,
      });
    for (const n of [0, 11]) {
      await expectRefused(round({ round_no: n }), "23514", "pet_battle_rounds_no_check");
    }
    for (const who of ["challenger", "opponent"]) {
      await expectRefused(
        round({ [`${who}_move`]: "dodge" }),
        "23514",
        `pet_battle_rounds_${who}_move_check`,
      );
    }
    const resolved = { challenger_damage: 0, opponent_damage: 2, resolved_at: new Date() };
    await expectRefused(
      round({ ...resolved, opponent_damage: 3 }),
      "23514",
      "pet_battle_rounds_damage_check",
    );
    for (const half of ["challenger_damage", "opponent_damage", "resolved_at"]) {
      await expectRefused(
        round({ ...resolved, [half]: null }),
        "23514",
        "pet_battle_rounds_resolved_check",
      );
    }
    await round({ ...resolved, challenger_move: null, opponent_move: "special" });
    await expectRefused(round({}), "23505", "pet_battle_rounds_pkey");
    await round({ round_no: 10, challenger_move: "attack", opponent_move: "guard" });
  });
});

describe("pet_battle_settings (db)", () => {
  it("settings", async () => {
    const { orgId } = newOrg();
    const { rows } = await pool.query(
      `insert into pet_battle_settings (org_id) values ($1)
       returning enabled, max_stake, daily_stake_cap`,
      [orgId],
    );
    expect(rows[0]).toEqual({ enabled: false, max_stake: 20, daily_stake_cap: 50 });
    const set = (stake: number, cap: number) =>
      pool.query(
        "update pet_battle_settings set max_stake = $2, daily_stake_cap = $3 where org_id = $1",
        [orgId, stake, cap],
      );
    await set(1, 1);
    await set(1000, 10000);
    // A stake out of range keeps the cap valid, and the other way round, so one check fails at a time.
    await expectRefused(set(0, 50), "23514", "pet_battle_settings_stake_check");
    await expectRefused(set(1001, 10000), "23514", "pet_battle_settings_stake_check");
    await expectRefused(set(1, 10001), "23514", "pet_battle_settings_cap_check");
    await expectRefused(set(20, 19), "23514", "pet_battle_settings_cap_check");
  });
});

describe("pet battle org scope and rooms (db)", () => {
  it("org scope", async () => {
    const s = await setup();
    const o = await setup();
    const r1 = s.rooms[0];
    await expectRefused(
      open(s.orgId, r1, { id: o.a.id, petId: s.a.petId }),
      "23503",
      "pet_battles_challenger_fkey",
    );
    await expectRefused(
      open(s.orgId, r1, { id: s.a.id, petId: o.a.petId }),
      "23503",
      "pet_battles_challenger_pet_fkey",
    );
    await expectRefused(
      open(s.orgId, r1, s.a, running({ id: o.b.id, petId: s.b.petId })),
      "23503",
      "pet_battles_opponent_fkey",
    );
    await expectRefused(
      open(s.orgId, r1, s.a, running({ id: s.b.id, petId: o.b.petId })),
      "23503",
      "pet_battles_opponent_pet_fkey",
    );
    const foreign = await open(o.orgId, o.rooms[0], o.a);
    await expectRefused(
      insertRow("pet_battle_rounds", {
        org_id: s.orgId,
        match_id: foreign,
        round_no: 1,
        deadline_at: new Date(),
      }),
      "23503",
      "pet_battle_rounds_match_fkey",
    );
  });

  it("a deleted room keeps the battle", async () => {
    const s = await setup();
    const r1 = s.rooms[0];
    const id = await open(s.orgId, r1, s.a);
    await pool.query("delete from rooms where id = $1", [r1]);
    const { rows } = await pool.query("select room_id from pet_battles where id = $1", [id]);
    expect(rows).toEqual([{ room_id: r1 }]);
  });
});
