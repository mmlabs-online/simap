import pg from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { assertTestDb, testPool } from "@/test/db/fixtures";
import { enablePoints } from "@/test/db/lottery";
import { balanceOf, disableRoom, type Fighter, type World } from "@/test/db/pet-battle";
import {
  addPlayer,
  addTable,
  age,
  bet,
  dealDeck,
  lapse,
  opened,
  roundOf,
  roundRow,
  xidachLedger,
  xidachSwitch,
  xidachWorld,
  enlargeTable,
} from "@/test/db/xidach";
import { settleOwnXidachQuietly, settleXidachDue, settleXidachQuietly } from "./settle";
import { shuffledDeck } from "./shuffle";

// SIM-283: GAM-15 *No scheduler*, GAM-13 *Stopping*. SIM-284: a round with a bet is dealt, played out and paid.

vi.mock("./shuffle", async (original) => {
  const real = await original<typeof import("./shuffle")>();
  return { shuffledDeck: vi.fn(real.shuffledDeck) };
});

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});
afterEach(() => {
  vi.mocked(shuffledDeck).mockReset();
});

async function round(w?: World) {
  const world = w ?? (await xidachWorld(pool));
  const banker = await addPlayer(world, { balance: 200 });
  return { w: world, banker, id: await opened(banker) };
}

/** The bank is back once and the rows of the round sum to 0. */
async function returned(w: World, id: string, banker: Fighter) {
  expect((await roundRow(w, id)).status).toBe("cancelled");
  const rows = (await xidachLedger(w)).filter((r) => r[3] === id);
  expect(rows.map((r) => [r[1], r[2]])).toEqual([
    ["xidach_hold", -100],
    ["xidach_return", 100],
  ]);
  expect(await balanceOf(banker)).toBe(200);
}

const STOPS: [string, (w: World) => Promise<unknown>][] = [
  ["cookies off", (w) => enablePoints(pool, w.orgId, false)],
  ["game off", (w) => xidachSwitch(w, false)],
  [
    "event ranking",
    (w) =>
      pool.query("update points_settings set event_ranking_on = true where org_id = $1", [w.orgId]),
  ],
  [
    "table removed",
    (w) =>
      pool.query("delete from layout_fixtures where org_id = $1 and room_id = $2", [
        w.orgId,
        w.room,
      ]),
  ],
  ["room disabled", (w) => disableRoom(w, w.room)],
  [
    "room deleted",
    async (w) => {
      for (const table of ["presence", "seats", "layout_fixtures"]) {
        await pool.query(`delete from ${table} where org_id = $1 and room_id = $2`, [
          w.orgId,
          w.room,
        ]);
      }
      await pool.query("delete from rooms where org_id = $1 and id = $2", [w.orgId, w.room]);
    },
  ],
];

describe("lapse (db)", () => {
  it("nothing due: nothing changes", async () => {
    const { w, id } = await round();
    await settleXidachDue(pool, w.scope);
    expect((await roundRow(w, id)).status).toBe("betting");
  });

  it("the 7 x 5 set is a table too: the round stays; removing it stops the round (SIM-302)", async () => {
    const { w, id, banker } = await round();
    await enlargeTable(w);
    await settleXidachDue(pool, w.scope);
    expect((await roundRow(w, id)).status).toBe("betting");
    await pool.query("delete from layout_fixtures where org_id = $1 and room_id = $2", [
      w.orgId,
      w.room,
    ]);
    await settleXidachDue(pool, w.scope);
    await returned(w, id, banker);
  });

  it("an overdue round without a bet ends at its deadline and returns the bank", async () => {
    const { w, id, banker } = await round();
    await lapse(w, id);
    const deadline = (await roundRow(w, id)).deadline_at;
    await settleXidachDue(pool, w.scope);
    await returned(w, id, banker);
    expect((await roundRow(w, id)).ended_at).toEqual(deadline);
    const actors = await pool.query(
      "select actor from points_ledger where org_id = $1 and source = 'xidach_return'",
      [w.orgId],
    );
    expect(actors.rows).toEqual([{ actor: "system" }]);
  });

  it.each(STOPS)("%s cancels at once, ended now", async (_name, stop) => {
    const { w, id, banker } = await round();
    await stop(w);
    const before = Date.now();
    await settleXidachDue(pool, w.scope);
    await returned(w, id, banker);
    const row = await roundRow(w, id);
    expect(Math.abs(row.ended_at.getTime() - before)).toBeLessThan(5000);
    expect(row.ended_at.getTime()).toBeLessThan(row.opened_at.getTime() + 60_000);
  });

  it("two resolvers in parallel pay once", async () => {
    for (let i = 0; i < 5; i++) {
      const { w, id, banker } = await round();
      await lapse(w, id);
      const wait = { sub: banker.sub };
      await Promise.all([
        settleXidachDue(pool, w.scope, wait),
        settleXidachDue(pool, w.scope, wait),
        settleOwnXidachQuietly(pool, w.scope, banker.sub),
      ]);
      await returned(w, id, banker);
    }
  });

  it("a deactivated banker is paid", async () => {
    const { w, id, banker } = await round();
    await pool.query("update members set left_org_at = now() where id = $1", [banker.id]);
    await lapse(w, id);
    await settleXidachDue(pool, w.scope);
    await returned(w, id, banker);
  });

  it("another org is untouched", async () => {
    const mine = await round();
    const theirs = await round();
    await lapse(mine.w, mine.id);
    await lapse(theirs.w, theirs.id);
    await settleXidachDue(pool, mine.w.scope);
    await returned(mine.w, mine.id, mine.banker);
    expect((await roundRow(theirs.w, theirs.id)).status).toBe("betting");
  });

  it("the balance read settles the own round only", async () => {
    const own = await round();
    const room = await addTable(own.w, "X02");
    const banker = await addPlayer(own.w, { balance: 200, room });
    const other = await opened(banker, { roomId: room });
    await lapse(own.w, own.id);
    await lapse(own.w, other);
    await settleOwnXidachQuietly(pool, own.w.scope, own.banker.sub);
    await returned(own.w, own.id, own.banker);
    expect((await roundRow(own.w, other)).status).toBe("betting");
  });

  it("a locked round is skipped, or given up after 1 s when it blocks the caller", async () => {
    const { w, id, banker } = await round();
    await lapse(w, id);
    const holder = new pg.Client({ connectionString: inject("simapTestDbUrl") });
    await holder.connect();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await holder.query("begin");
      await holder.query("select 1 from xidach_rounds where id = $1 for update", [id]);
      let started = Date.now();
      await settleXidachQuietly(pool, w.scope);
      await settleOwnXidachQuietly(pool, w.scope, banker.sub);
      expect(Date.now() - started).toBeLessThan(900);
      expect(log).not.toHaveBeenCalled();
      started = Date.now();
      await settleXidachQuietly(pool, w.scope, { sub: banker.sub });
      expect(Date.now() - started).toBeGreaterThanOrEqual(900);
      expect(log.mock.calls.map((c) => JSON.parse(c[0] as string))).toEqual([
        { event: "xidach_settle_failed", code: "55P03", roundId: id },
      ]);
      expect((await roundRow(w, id)).status).toBe("betting");
    } finally {
      log.mockRestore();
      await holder.query("rollback");
      await holder.end();
    }
  });
});

// Player 1 is played up from 5 and beats the banker's 18; player 2 stands at 17 and loses.
const DECK = dealDeck(
  [
    ["2S", "3S"],
    ["KD", "7D"],
  ],
  ["KH", "8H"],
  ["4C", "KC"],
);

/** A betting round with two bets of 10, its deadline a second in the past. */
async function lapsedRound() {
  vi.mocked(shuffledDeck).mockReturnValue(DECK);
  const { w, banker, id } = await round();
  const players = [await addPlayer(w), await addPlayer(w)];
  for (const p of players) roundOf(await bet(p, id));
  await lapse(w, id);
  return { w, banker, players, id };
}

/** Everything that must not depend on when the round was read. */
async function outcome(w: World, id: string) {
  const { rows } = await pool.query(
    "select status, deck, banker_cards, deadline_at, dealt_at, ended_at from xidach_rounds where id = $1",
    [id],
  );
  const hands = await pool.query(
    "select seat, cards, ended, result, amount from xidach_hands where round_id = $1 order by seat",
    [id],
  );
  const r = rows[0];
  return {
    status: r.status,
    deck: r.deck,
    bankerCards: r.banker_cards,
    lasted: r.ended_at.getTime() - r.dealt_at.getTime(),
    hands: hands.rows,
    returns: (await xidachLedger(w)).filter((x) => x[1] === "xidach_return").map((x) => x[2]),
  };
}

const EXPECTED = {
  status: "finished",
  deck: DECK,
  bankerCards: ["KH", "8H"],
  lasted: 70_000,
  hands: [
    { seat: 1, cards: ["2S", "3S", "4C", "KC"], ended: true, result: "win", amount: 10 },
    { seat: 2, cards: ["KD", "7D"], ended: true, result: "lose", amount: -10 },
  ],
  returns: [30, 10, 100],
};

async function paidOnce(w: World, id: string) {
  const got = await outcome(w, id);
  expect({ ...got, returns: [...got.returns].sort() }).toEqual({
    ...EXPECTED,
    returns: [...EXPECTED.returns].sort(),
  });
  const sum = await pool.query(
    "select sum(amount)::int as total from points_ledger where org_id = $1 and source like 'xidach%'",
    [w.orgId],
  );
  expect(sum.rows[0].total).toBe(0);
}

describe("a round with a bet (db)", () => {
  it("phase by phase", async () => {
    const { w, id } = await lapsedRound();
    await settleXidachDue(pool, w.scope);
    expect((await roundRow(w, id)).status).toBe("players");
    await age(w, id, 40);
    await settleXidachDue(pool, w.scope);
    expect((await roundRow(w, id)).status).toBe("banker");
    await age(w, id, 30);
    await settleXidachDue(pool, w.scope);
    await paidOnce(w, id);
  });

  it.each([40, 86_400])("read %i s late gives the same result, on a fresh pool", async (late) => {
    const { w, id } = await lapsedRound();
    await age(w, id, late);
    const fresh = testPool();
    try {
      await settleXidachDue(fresh, w.scope);
      // 40 s late the players' time is over, the banker's not yet.
      if (late === 40) {
        expect((await roundRow(w, id)).status).toBe("banker");
        await age(w, id, 30);
        await settleXidachDue(fresh, w.scope);
      }
    } finally {
      await fresh.end();
    }
    await paidOnce(w, id);
  });

  it.each([
    ...STOPS,
    [
      "maintenance",
      (w: World) =>
        pool.query(
          `insert into org_settings (org_id, maintenance_enabled) values ($1, true)
           on conflict (org_id) do update set maintenance_enabled = true`,
          [w.orgId],
        ),
    ],
    [
      "a deactivated banker and player",
      (w: World) =>
        pool.query("update members set left_org_at = now() where org_id = $1", [w.orgId]),
    ],
  ] as typeof STOPS)("%s: keeps its betting deadline, then pays", async (_name, stop) => {
    vi.mocked(shuffledDeck).mockReturnValue(DECK);
    const { w, id } = await round();
    for (let i = 0; i < 2; i++) roundOf(await bet(await addPlayer(w), id));
    await stop(w);
    const deadline = (await roundRow(w, id)).deadline_at;
    await settleXidachDue(pool, w.scope);
    expect(await roundRow(w, id)).toMatchObject({ status: "betting", deadline_at: deadline });
    await age(w, id, 3600);
    await settleXidachDue(pool, w.scope);
    await paidOnce(w, id);
  });

  it("a player's own balance read settles it", async () => {
    const { w, players, id } = await lapsedRound();
    await age(w, id, 3600);
    await settleOwnXidachQuietly(pool, w.scope, players[1]!.sub);
    await paidOnce(w, id);
  });

  it("a locked round is waited for by a player and by `all`, and skipped by others", async () => {
    const { w, players, id } = await lapsedRound();
    const holder = new pg.Client({ connectionString: inject("simapTestDbUrl") });
    await holder.connect();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await holder.query("begin");
      await holder.query("select 1 from xidach_rounds where id = $1 for update", [id]);
      await settleXidachQuietly(pool, w.scope);
      expect(log).not.toHaveBeenCalled();
      await settleXidachQuietly(pool, w.scope, { sub: players[0]!.sub });
      await settleXidachQuietly(pool, w.scope, "all");
      expect(log.mock.calls.map((c) => JSON.parse(c[0] as string).code)).toEqual([
        "55P03",
        "55P03",
      ]);
    } finally {
      log.mockRestore();
      await holder.query("rollback");
      await holder.end();
    }
  });

  it("another org's round is left", async () => {
    const mine = await lapsedRound();
    const theirs = await lapsedRound();
    await settleXidachDue(pool, mine.w.scope);
    expect((await roundRow(mine.w, mine.id)).status).toBe("players");
    expect((await roundRow(theirs.w, theirs.id)).status).toBe("betting");
  });
});
