import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, addRoom, addSeat, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { getOrCreateMember } from "@/server/members/members";
import { listSeatSets } from "./seat-sets";

let pool: pg.Pool;

const one = async (sql: string, values: unknown[]) => (await pool.query(sql, values)).rows[0];
const seeded = async () => {
  const o = newOrg();
  await addMember(pool, o.orgId);
  return o;
};
const insertSet = (
  org: string,
  name: string,
  mode: string,
  desk: string | null,
  chair: string | null,
  extra = { isDefault: false, hidden: false },
) =>
  pool.query(
    `insert into seat_sets (org_id, name, mode, desk_key, chair_key, is_default, hidden)
     values ($1, $2, $3, $4, $5, $6, $7) returning id`,
    [org, name, mode, desk, chair, extra.isDefault, extra.hidden],
  );
const refusedWith = async (p: Promise<unknown>, code: string, constraint?: string) => {
  const e = await p.then(
    () => null,
    (err) => err as { code?: string; constraint?: string },
  );
  expect(e?.code).toBe(code);
  if (constraint) expect(e?.constraint).toBe(constraint);
};
const standardId = async (orgId: string) =>
  (await one("select id from seat_sets where org_id = $1 and is_default", [orgId]))?.id;

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

describe("seat sets (db)", () => {
  it("a new member seeds exactly one Standard default set", async () => {
    const o = newOrg();
    const who = (n: string) => ({ sub: randomUUID(), email: `${n}@simap.example` });
    expect((await getOrCreateMember(pool, o.scope, who("a"))).ok).toBe(true);
    const rows = (await pool.query("select * from seat_sets where org_id = $1", [o.orgId])).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      name: "Standard",
      mode: "desk_chair",
      desk_key: "desk.single",
      chair_key: "chair.office",
      hidden: false,
      is_default: true,
    });
    await getOrCreateMember(pool, o.scope, who("b"));
    expect(
      (await one("select count(*)::int n from seat_sets where org_id = $1", [o.orgId])).n,
    ).toBe(1);
  });

  it("a reseed adds no set and does not change it", async () => {
    const o = await seeded();
    const before = await one("select * from seat_sets where org_id = $1", [o.orgId]);
    await pool.query("select seat_sets_seed($1)", [o.orgId]);
    expect((await pool.query("select * from seat_sets where org_id = $1", [o.orgId])).rows).toEqual(
      [before],
    );
  });

  it("a second default set is refused", async () => {
    const o = await seeded();
    await refusedWith(
      insertSet(o.orgId, "Other", "desk", "desk.single", null, { isDefault: true, hidden: false }),
      "23505",
      "seat_sets_org_default_key",
    );
  });

  it("mode/key check", async () => {
    const o = await seeded();
    const bad: [string, string | null, string | null][] = [
      ["desk", null, null],
      ["chair", null, null],
      ["desk_chair", "desk.single", null],
      ["desk_chair", null, "chair.office"],
      ["desk", "desk.single", "chair.office"],
    ];
    for (const [i, [mode, d, c]] of bad.entries()) {
      await refusedWith(
        insertSet(o.orgId, `Bad ${i}`, mode, d, c),
        "23514",
        "seat_sets_keys_check",
      );
    }
    await insertSet(o.orgId, "Desks", "desk", "desk.single", null);
    await insertSet(o.orgId, "Chairs", "chair", null, "chair.office");
  });

  it("mode, name and default/hidden checks", async () => {
    const o = await seeded();
    await refusedWith(
      insertSet(o.orgId, "X", "table", "desk.single", "chair.office"),
      "23514",
      "seat_sets_mode_check",
    );
    await refusedWith(
      insertSet(o.orgId, "  ", "desk", "desk.single", null),
      "23514",
      "seat_sets_name_check",
    );
    await refusedWith(
      insertSet(o.orgId, "n".repeat(61), "desk", "desk.single", null),
      "23514",
      "seat_sets_name_check",
    );
    await refusedWith(
      pool.query("update seat_sets set hidden = true where org_id = $1 and is_default", [o.orgId]),
      "23514",
      "seat_sets_default_not_hidden_check",
    );
  });

  it("name is unique case-, space- and diacritic-case-insensitively", async () => {
    const o = await seeded();
    await insertSet(o.orgId, "Bàn đơn", "desk", "desk.single", null);
    await refusedWith(
      insertSet(o.orgId, "  BÀN   ĐƠN ", "desk", "desk.single", null),
      "23505",
      "seat_sets_org_name_key",
    );
    await refusedWith(
      insertSet(o.orgId, "standard", "desk", "desk.single", null),
      "23505",
      "seat_sets_org_name_key",
    );
  });

  it("keys must exist in the org's map items", async () => {
    const o = await seeded();
    await refusedWith(
      insertSet(o.orgId, "Ghost", "desk", "no.such", null),
      "23503",
      "seat_sets_desk_fkey",
    );
    await refusedWith(
      pool.query("delete from map_items where org_id = $1 and builtin_key = 'desk.single'", [
        o.orgId,
      ]),
      "23503",
    );
  });

  it("a seat inserted without a set gets the org's Standard set", async () => {
    const o = await seeded();
    const room = await addRoom(pool, o.orgId, "S1");
    const seat = await addSeat(pool, o.orgId, room, "S1", 1);
    expect((await one("select seat_set_id from seats where id = $1", [seat])).seat_set_id).toBe(
      await standardId(o.orgId),
    );
  });

  it("a seat cannot reference another org's set", async () => {
    const o = await seeded();
    const other = await seeded();
    const room = await addRoom(pool, o.orgId, "S2");
    const seat = await addSeat(pool, o.orgId, room, "S2", 1);
    const foreign = await standardId(other.orgId);
    await refusedWith(
      pool.query("update seats set seat_set_id = $2 where id = $1", [seat, foreign]),
      "23503",
      "seats_seat_set_fkey",
    );
    await refusedWith(
      pool.query(
        "insert into seats (org_id, room_id, seq, code, seat_set_id) values ($1, $2, 2, 'S2-02', $3)",
        [o.orgId, room, foreign],
      ),
      "23503",
      "seats_seat_set_fkey",
    );
  });

  it("an explicit seat_set_id on insert is kept", async () => {
    const o = await seeded();
    const room = await addRoom(pool, o.orgId, "S3");
    const set = (await insertSet(o.orgId, "Desks", "desk", "desk.single", null)).rows[0].id;
    const seat = (
      await pool.query(
        "insert into seats (org_id, room_id, seq, code, seat_set_id) values ($1, $2, 1, 'S3-01', $3) returning id",
        [o.orgId, room, set],
      )
    ).rows[0].id;
    expect((await one("select seat_set_id from seats where id = $1", [seat])).seat_set_id).toBe(
      set,
    );
  });

  it("a seat in an org with no default set keeps a null set", async () => {
    const o = newOrg();
    const room = await addRoom(pool, o.orgId, "S4");
    const seat = await addSeat(pool, o.orgId, room, "S4", 1);
    expect(
      (await one("select seat_set_id from seats where id = $1", [seat])).seat_set_id,
    ).toBeNull();
  });

  it("listSeatSets returns only the caller's sets, default first", async () => {
    const o = await seeded();
    const other = await seeded();
    await insertSet(o.orgId, "Desks", "desk", "desk.single", null);
    await insertSet(other.orgId, "Theirs", "chair", null, "chair.office");
    const { sets } = (await listSeatSets(pool, o.scope)).value;
    expect(sets.map((s) => s.name)).toEqual(["Standard", "Desks"]);
    expect(sets[0]).toMatchObject({
      mode: "desk_chair",
      deskKey: "desk.single",
      chairKey: "chair.office",
      hidden: false,
      isDefault: true,
    });
    expect(sets[1]).toMatchObject({ mode: "desk", chairKey: null, isDefault: false });
  });
});

describe("seat sets hardening (db)", () => {
  it("deleting the default set is refused (55000 seat_sets_default_kept)", async () => {
    const o = await seeded();
    await refusedWith(
      pool.query("delete from seat_sets where org_id = $1 and is_default", [o.orgId]),
      "55000",
      "seat_sets_default_kept",
    );
    expect(await standardId(o.orgId)).toBeTruthy();
  });

  it("un-defaulting the default set is refused", async () => {
    const o = await seeded();
    await refusedWith(
      pool.query("update seat_sets set is_default = false where org_id = $1 and is_default", [
        o.orgId,
      ]),
      "55000",
      "seat_sets_default_kept",
    );
  });

  it("moving the default set to another org is refused", async () => {
    const o = await seeded();
    const other = await seeded();
    await refusedWith(
      pool.query("update seat_sets set org_id = $2 where id = $1", [
        await standardId(o.orgId),
        other.orgId,
      ]),
      "55000",
      "seat_sets_default_kept",
    );
  });

  it("a non-default set can still be deleted and renamed; the default can still be renamed and edited", async () => {
    const o = await seeded();
    const id = (await insertSet(o.orgId, "Desks", "desk", "desk.single", null)).rows[0].id;
    await pool.query("update seat_sets set name = 'Desks 2' where id = $1", [id]);
    await pool.query("delete from seat_sets where id = $1", [id]);
    await pool.query(
      "update seat_sets set name = 'Main', hidden = false, updated_at = now() where org_id = $1 and is_default",
      [o.orgId],
    );
    await pool.query("update seat_sets set is_default = true where org_id = $1 and is_default", [
      o.orgId,
    ]);
    expect(
      (await one("select name from seat_sets where id = $1", [await standardId(o.orgId)])).name,
    ).toBe("Main");
  });

  it("a member insert after the default was renamed adds no Standard", async () => {
    const o = await seeded();
    await pool.query("update seat_sets set name = 'Main' where org_id = $1 and is_default", [
      o.orgId,
    ]);
    await addMember(pool, o.orgId);
    const rows = (await pool.query("select name from seat_sets where org_id = $1", [o.orgId])).rows;
    expect(rows).toEqual([{ name: "Main" }]);
  });

  it('seed in an org with a non-default "Standard" and no default raises 23505 seat_sets_org_name_key', async () => {
    const o = newOrg();
    await pool.query("select map_items_seed($1)", [o.orgId]);
    await insertSet(o.orgId, "Standard", "desk", "desk.single", null);
    await refusedWith(
      pool.query("select seat_sets_seed($1)", [o.orgId]),
      "23505",
      "seat_sets_org_name_key",
    );
    await refusedWith(addMember(pool, o.orgId), "23505", "seat_sets_org_name_key");
    expect(
      (
        await one("select count(*)::int n from seat_sets where org_id = $1 and is_default", [
          o.orgId,
        ])
      ).n,
    ).toBe(0);
    expect((await one("select count(*)::int n from members where org_id = $1", [o.orgId])).n).toBe(
      0,
    );
  });

  it("the seed still creates Standard in a new org with only non-clashing sets", async () => {
    const o = newOrg();
    await pool.query("select map_items_seed($1)", [o.orgId]);
    await insertSet(o.orgId, "Desks", "desk", "desk.single", null);
    await pool.query("select seat_sets_seed($1)", [o.orgId]);
    const rows = (
      await pool.query("select name from seat_sets where org_id = $1 and is_default", [o.orgId])
    ).rows;
    expect(rows).toEqual([{ name: "Standard" }]);
  });
});

describe("seat sets concurrency (db)", () => {
  const defaults = async (org: string) =>
    (await one("select count(*)::int n from seat_sets where org_id = $1 and is_default", [org])).n;
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  const twoClients = async (fn: (c1: pg.PoolClient, c2: pg.PoolClient) => Promise<void>) => {
    const c1 = await pool.connect();
    const c2 = await pool.connect();
    try {
      await fn(c1, c2);
    } finally {
      for (const c of [c1, c2]) {
        await c.query("rollback").catch(() => undefined);
        c.release();
      }
    }
  };
  const waitForLockWait = async (pid: number) => {
    for (let i = 0; i < 150; i++) {
      const r = await one("select wait_event_type from pg_stat_activity where pid = $1", [pid]);
      if (r?.wait_event_type === "Lock") return;
      await sleep(20);
    }
    throw new Error("second client never waited on a lock");
  };
  const describeErr = (i: number, r: PromiseSettledResult<unknown>) => {
    if (r.status === "fulfilled") return "";
    const e = r.reason as { code?: string; constraint?: string; message?: string };
    return `round ${i}: ${e.code} ${e.constraint} ${e.message}`;
  };

  it("two first members of a new org on separate clients both succeed with one default (deterministic barrier)", async () => {
    const o = newOrg();
    await twoClients(async (c1, c2) => {
      const pid2 = (await c2.query("select pg_backend_pid() as pid")).rows[0].pid as number;
      await c1.query("begin");
      await addMember(c1, o.orgId);
      await c2.query("begin");
      const p2 = addMember(c2, o.orgId);
      p2.catch(() => undefined);
      await waitForLockWait(pid2);
      await c1.query("commit");
      await p2;
      await c2.query("commit");
    });
    expect(await defaults(o.orgId)).toBe(1);
    expect((await one("select count(*)::int n from members where org_id = $1", [o.orgId])).n).toBe(
      2,
    );
  });

  it("parallel first members of fresh orgs never fail (20 rounds, Promise.all)", async () => {
    await twoClients(async (c1, c2) => {
      for (let i = 0; i < 20; i++) {
        const o = newOrg();
        await c1.query("begin");
        await c2.query("begin");
        // Each client commits right after its own insert; the second one waits for the first.
        const res = await Promise.allSettled(
          [c1, c2].map(async (c) => {
            await addMember(c, o.orgId);
            await c.query("commit");
          }),
        );
        const errs = res.map((r) => describeErr(i, r)).filter(Boolean);
        for (const c of [c1, c2]) await c.query("rollback").catch(() => undefined);
        expect(errs, errs.join("; ")).toEqual([]);
        expect(await defaults(o.orgId)).toBe(1);
      }
    });
  });

  it("concurrent seeds in an org with a catalog and no default end with one default (20 rounds)", async () => {
    await twoClients(async (c1, c2) => {
      for (let i = 0; i < 20; i++) {
        const o = newOrg();
        await pool.query("select map_items_seed($1)", [o.orgId]);
        await c1.query("begin");
        await c2.query("begin");
        const res = await Promise.allSettled(
          [c1, c2].map(async (c) => {
            await c.query("select seat_sets_seed($1)", [o.orgId]);
            await c.query("commit");
          }),
        );
        const errs = res.map((r) => describeErr(i, r)).filter(Boolean);
        for (const c of [c1, c2]) await c.query("rollback").catch(() => undefined);
        expect(errs, errs.join("; ")).toEqual([]);
        expect(await defaults(o.orgId)).toBe(1);
      }
    });
  });

  it("parallel member inserts in an org that has a default add no set", async () => {
    const o = await seeded();
    const before = (await pool.query("select * from seat_sets where org_id = $1", [o.orgId])).rows;
    await twoClients(async (c1, c2) => {
      await c1.query("begin");
      await c2.query("begin");
      await Promise.all(
        [c1, c2].map(async (c) => {
          await addMember(c, o.orgId);
          await c.query("commit");
        }),
      );
    });
    const after = (await pool.query("select * from seat_sets where org_id = $1", [o.orgId])).rows;
    expect(after).toHaveLength(1);
    expect(after).toEqual(before);
  });

  it("seeds of different orgs do not wait on each other", async () => {
    const a = newOrg();
    const b = newOrg();
    await twoClients(async (c1, c2) => {
      await c1.query("begin");
      await c1.query("select seat_sets_seed($1)", [a.orgId]);
      const done = c2.query("select seat_sets_seed($1)", [b.orgId]).then(() => "done");
      const winner = await Promise.race([done, sleep(2000).then(() => "timeout")]);
      expect(winner).toBe("done");
      await c1.query("rollback");
    });
    expect(await defaults(b.orgId)).toBe(1);
  });
});
