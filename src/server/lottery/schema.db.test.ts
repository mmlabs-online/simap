import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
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

// SIM-214: the SiLoteri schema. Test data uses zero buffers; the drawn number and salt are never printed (R3, GAM-07).

let pool: pg.Pool;

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

type Q = Pick<pg.Pool, "query">;
type Org = ReturnType<typeof newOrg>;

async function expectRefused(p: Promise<unknown>, code: string, constraint?: string) {
  const e = await p.then(
    () => null,
    (err) => err as { code?: string; constraint?: string },
  );
  expect(e, "statement was accepted").not.toBeNull();
  expect(e!.code).toBe(code);
  if (constraint) expect(e!.constraint).toBe(constraint);
}

const T0 = Date.parse("2026-12-20T00:00:00Z");
const at = (minutes: number) => new Date(T0 + minutes * 60_000).toISOString();

type DrawOpts = {
  drawNo?: number;
  drawAt?: string;
  openedAt?: string;
  salesCloseAt?: string;
  ticketPrice?: number;
  seedAdded?: number;
  carryIn?: number;
  commitment?: Buffer;
  number?: number;
  salt?: Buffer;
  status?: string;
  matchRule?: string;
  twoDigitPrize?: number;
};

/** Inserts a valid open draw (unless overridden) and returns its id. */
async function draw(orgId: string, o: DrawOpts = {}, q: Q = pool): Promise<string> {
  const n = o.drawNo ?? 1;
  // SIM-234 columns are sent only when set, so existing tests keep the previous image's column list.
  const extraCols = [
    ...(o.matchRule !== undefined ? ["match_rule"] : []),
    ...(o.twoDigitPrize !== undefined ? ["two_digit_prize"] : []),
  ];
  const extraVals = [o.matchRule, o.twoDigitPrize].filter((v) => v !== undefined);
  const { rows } = await q.query(
    `insert into lottery_draws (org_id, draw_no, opened_at, sales_close_at, draw_at, ticket_price, seed_added,
                                carry_in, commitment, number, salt, status${extraCols.map((c) => `, ${c}`).join("")})
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12${extraVals.map((_, i) => `, $${13 + i}`).join("")})
     returning id`,
    [
      orgId,
      n,
      o.openedAt ?? at(n * 240 - 240),
      o.salesCloseAt ?? at(n * 240 - 1),
      o.drawAt ?? at(n * 240),
      o.ticketPrice ?? 10,
      o.seedAdded ?? 0,
      o.carryIn ?? 0,
      o.commitment ?? Buffer.alloc(32),
      o.number ?? 7,
      o.salt ?? Buffer.alloc(16),
      o.status ?? "open",
      ...extraVals,
    ],
  );
  return rows[0].id;
}

/** Inserts the `lottery_ticket` ledger row (ref = ticket id) and returns its id. */
async function ledger(orgId: string, memberId: string, ticketId: string, price = 10, q: Q = pool) {
  const { rows } = await q.query(
    `insert into points_ledger (org_id, member_id, amount, source, ref, actor, earn_month)
     values ($1, $2, $3, 'lottery_ticket', $4, 'system', '2000-01-01') returning id`,
    [orgId, memberId, -price, ticketId],
  );
  return rows[0].id as string;
}

type TicketOpts = {
  id?: string;
  number?: number;
  price?: number;
  requestId?: string;
  status?: string;
  ledgerId?: string;
  digitSet?: string;
  digitsMatched?: number;
};

/** Inserts a ticket with its ledger row (ledger first, as the buy engine will). Returns the ticket id. */
async function ticket(
  orgId: string,
  drawId: string,
  memberId: string,
  o: TicketOpts = {},
  q: Q = pool,
): Promise<string> {
  const id = o.id ?? randomUUID();
  const ledgerId = o.ledgerId ?? (await ledger(orgId, memberId, id, o.price ?? 10, q));
  await q.query(
    `insert into lottery_tickets (id, org_id, draw_id, member_id, number, price_paid, request_id, ledger_id, status${
      o.digitSet !== undefined ? ", digit_set" : ""
    }${o.digitsMatched !== undefined ? ", digits_matched" : ""})
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9${o.digitSet !== undefined ? ", $10" : ""}${
       o.digitsMatched !== undefined ? `, $${o.digitSet !== undefined ? 11 : 10}` : ""
     })`,
    [
      id,
      orgId,
      drawId,
      memberId,
      o.number ?? 5,
      o.price ?? 10,
      o.requestId ?? randomUUID(),
      ledgerId,
      o.status ?? "active",
      ...(o.digitSet !== undefined ? [o.digitSet] : []),
      ...(o.digitsMatched !== undefined ? [o.digitsMatched] : []),
    ],
  );
  return id;
}

async function org(): Promise<Org & { memberId: string }> {
  const o = newOrg();
  return { ...o, memberId: await addMember(pool, o.orgId) };
}

describe("lottery_settings (db)", () => {
  const insert = (orgId: string, col?: string, value?: number) =>
    col
      ? pool.query(`insert into lottery_settings (org_id, ${col}) values ($1, $2)`, [orgId, value])
      : pool.query("insert into lottery_settings (org_id) values ($1)", [orgId]);

  it("insert (org_id) gives enabled false, interval 4, price 10, starting 1000, show names true, carried 0", async () => {
    const { orgId } = newOrg();
    await insert(orgId);
    const { rows } = await pool.query(
      `select enabled, draw_interval_hours, ticket_price, starting_jackpot, show_winner_names, carried_jackpot,
              updated_by
         from lottery_settings where org_id = $1`,
      [orgId],
    );
    expect(rows[0]).toEqual({
      enabled: false,
      draw_interval_hours: 4,
      ticket_price: 10,
      starting_jackpot: 1000,
      show_winner_names: true,
      carried_jackpot: 0,
      updated_by: null,
    });
  });

  it("lottery_settings and lottery_draws have no ticket_cap column", async () => {
    const { rows } = await pool.query(
      `select table_name from information_schema.columns
        where table_schema = current_schema() and column_name = 'ticket_cap'
          and table_name in ('lottery_settings', 'lottery_draws')`,
    );
    expect(rows).toEqual([]);
  });

  it("interval 1,2,3,4,6,8,12,24 accepted; 0,5,7,25 -> lottery_settings_interval_check", async () => {
    for (const ok of [1, 2, 3, 4, 6, 8, 12, 24]) {
      await insert(newOrg().orgId, "draw_interval_hours", ok);
    }
    for (const bad of [0, 5, 7, 25]) {
      await expectRefused(
        insert(newOrg().orgId, "draw_interval_hours", bad),
        "23514",
        "lottery_settings_interval_check",
      );
    }
  });

  it("price 1 and 1000 accepted; 0 and 1001 refused (lottery_settings_price_check)", async () => {
    for (const ok of [1, 1000]) await insert(newOrg().orgId, "ticket_price", ok);
    for (const bad of [0, 1001]) {
      await expectRefused(
        insert(newOrg().orgId, "ticket_price", bad),
        "23514",
        "lottery_settings_price_check",
      );
    }
  });

  it("starting jackpot 0 and 100000 accepted; -1 and 100001 refused", async () => {
    for (const ok of [0, 100000]) await insert(newOrg().orgId, "starting_jackpot", ok);
    for (const bad of [-1, 100001]) {
      await expectRefused(
        insert(newOrg().orgId, "starting_jackpot", bad),
        "23514",
        "lottery_settings_jackpot_check",
      );
    }
  });

  it("carried jackpot 99999999 accepted; -1 and 100000000 refused", async () => {
    await insert(newOrg().orgId, "carried_jackpot", 99999999);
    for (const bad of [-1, 100000000]) {
      await expectRefused(
        insert(newOrg().orgId, "carried_jackpot", bad),
        "23514",
        "lottery_settings_carried_check",
      );
    }
  });

  it("a second row for one org -> 23505 lottery_settings_pkey", async () => {
    const { orgId } = newOrg();
    await insert(orgId);
    await expectRefused(insert(orgId), "23505", "lottery_settings_pkey");
  });
});

describe("lottery_draws (db)", () => {
  it("a valid open draw inserts; draw_no 0 refused", async () => {
    const { orgId } = newOrg();
    await draw(orgId);
    await expectRefused(draw(orgId, { drawNo: 0 }), "23514", "lottery_draws_draw_no_check");
  });

  it("number -1 and 1000 refused; 0 and 999 accepted", async () => {
    const { orgId } = newOrg();
    await draw(orgId, { drawNo: 1, number: 0 });
    await draw(orgId, { drawNo: 2, number: 999 });
    for (const bad of [-1, 1000]) {
      await expectRefused(
        draw(orgId, { drawNo: 3, number: bad }),
        "23514",
        "lottery_draws_number_check",
      );
    }
  });

  it("commitment 31 or 33 bytes refused; salt 15 or 65 bytes refused", async () => {
    const { orgId } = newOrg();
    for (const n of [31, 33]) {
      await expectRefused(
        draw(orgId, { commitment: Buffer.alloc(n) }),
        "23514",
        "lottery_draws_commitment_check",
      );
    }
    for (const n of [15, 65]) {
      await expectRefused(
        draw(orgId, { salt: Buffer.alloc(n) }),
        "23514",
        "lottery_draws_salt_check",
      );
    }
  });

  it("sales_close_at after draw_at refused; opened_at after sales_close_at refused", async () => {
    const { orgId } = newOrg();
    await expectRefused(
      draw(orgId, { salesCloseAt: at(10), drawAt: at(5) }),
      "23514",
      "lottery_draws_times_check",
    );
    await expectRefused(
      draw(orgId, { openedAt: at(10), salesCloseAt: at(5), drawAt: at(20) }),
      "23514",
      "lottery_draws_times_check",
    );
  });

  it("status 'cancelled' refused", async () => {
    const { orgId } = newOrg();
    // The status and result checks both refuse it; Postgres reports the first it evaluates.
    await expectRefused(draw(orgId, { status: "cancelled" }), "23514");
  });

  describe("results", () => {
    const settle = (
      orgId: string,
      id: string,
      v: {
        jackpot: number | null;
        winners: number | null;
        prize: number | null;
        remainder: number | null;
        settledAt?: string | null;
      },
    ) =>
      pool.query(
        `update lottery_draws set status = 'settled', jackpot = $3, winning_ticket_count = $4,
                prize_per_ticket = $5, remainder_out = $6, settled_at = $7
          where org_id = $1 and id = $2`,
        [
          orgId,
          id,
          v.jackpot,
          v.winners,
          v.prize,
          v.remainder,
          v.settledAt === undefined ? at(300) : v.settledAt,
        ],
      );

    it("open draw with jackpot (or settled_at) set alone refused by the guard; settled draw without settled_at or with null jackpot refused", async () => {
      const { orgId } = newOrg();
      const id = await draw(orgId);
      await expectRefused(
        pool.query("update lottery_draws set jackpot = 5 where org_id = $1 and id = $2", [
          orgId,
          id,
        ]),
        "55000",
        "lottery_draws_append_only",
      );
      await expectRefused(
        pool.query("update lottery_draws set settled_at = now() where org_id = $1 and id = $2", [
          orgId,
          id,
        ]),
        "55000",
        "lottery_draws_append_only",
      );
      await expectRefused(
        settle(orgId, id, { jackpot: 10, winners: 0, prize: 0, remainder: 10, settledAt: null }),
        "23514",
        "lottery_draws_result_check",
      );
      await expectRefused(
        settle(orgId, id, { jackpot: null, winners: 0, prize: 0, remainder: 10 }),
        "23514",
        "lottery_draws_result_check",
      );
    });

    it("settled jackpot 99999999 accepted, 100000000 refused; carry_in 99999999 + seed 1 refused; prize x winners + remainder > jackpot refused", async () => {
      const { orgId } = newOrg();
      const ok = await draw(orgId, { drawNo: 1 });
      await settle(orgId, ok, { jackpot: 99999999, winners: 0, prize: 0, remainder: 99999999 });
      const big = await draw(orgId, { drawNo: 2 });
      await expectRefused(
        settle(orgId, big, { jackpot: 100000000, winners: 0, prize: 0, remainder: 0 }),
        "23514",
        "lottery_draws_result_check",
      );
      await expectRefused(
        draw(orgId, { drawNo: 3, carryIn: 99999999, seedAdded: 1 }),
        "23514",
        "lottery_draws_carry_check",
      );
      await draw(orgId, { drawNo: 4, carryIn: 99999999, seedAdded: 0 });
      await expectRefused(
        settle(orgId, big, { jackpot: 1000, winners: 2, prize: 500, remainder: 1 }),
        "23514",
        "lottery_draws_result_check",
      );
    });

    it("update open -> settled with valid results accepted (no winner: 0, 0, remainder = jackpot; winners: 2 x 500 + 1 = 1001)", async () => {
      const { orgId } = newOrg();
      const a = await draw(orgId, { drawNo: 1 });
      await settle(orgId, a, { jackpot: 1000, winners: 0, prize: 0, remainder: 1000 });
      const b = await draw(orgId, { drawNo: 2 });
      await settle(orgId, b, { jackpot: 1001, winners: 2, prize: 500, remainder: 1 });
      const { rows } = await pool.query(
        "select status, jackpot, remainder_out from lottery_draws where org_id = $1 order by draw_no",
        [orgId],
      );
      expect(rows).toEqual([
        { status: "settled", jackpot: 1000, remainder_out: 1000 },
        { status: "settled", jackpot: 1001, remainder_out: 1 },
      ]);
    });
  });

  it("duplicate (org, draw_no) -> lottery_draws_org_draw_no_key; duplicate (org, draw_at) -> lottery_draws_org_draw_at_key", async () => {
    const { orgId } = newOrg();
    await draw(orgId, { drawNo: 1 });
    await expectRefused(
      draw(orgId, { drawNo: 1, drawAt: at(9000), salesCloseAt: at(8999), openedAt: at(8000) }),
      "23505",
      "lottery_draws_org_draw_no_key",
    );
    await expectRefused(
      draw(orgId, { drawNo: 2, drawAt: at(240), salesCloseAt: at(239), openedAt: at(0) }),
      "23505",
      "lottery_draws_org_draw_at_key",
    );
  });

  it("two open draws in one org (N closing, N+1 selling) are accepted", async () => {
    const { orgId } = newOrg();
    await draw(orgId, { drawNo: 1 });
    await draw(orgId, { drawNo: 2 });
    const { rows } = await pool.query(
      "select count(*)::int as n from lottery_draws where org_id = $1 and status = 'open'",
      [orgId],
    );
    expect(rows[0].n).toBe(2);
  });
});

describe("lottery_draws guard (db)", () => {
  const upd = (orgId: string, id: string, set: string) =>
    pool.query(`update lottery_draws set ${set} where org_id = $1 and id = $2`, [orgId, id]);
  const settleSet = `status = 'settled', jackpot = 10, winning_ticket_count = 0, prize_per_ticket = 0,
    remainder_out = 10, settled_at = now()`;
  const G = "lottery_draws_append_only";

  it("on an open draw, number, salt, commitment, draw_at and the other fixed columns -> 55000 lottery_draws_append_only", async () => {
    const o = await org();
    const id = await draw(o.orgId);
    for (const set of [
      "number = 8",
      "salt = decode('00112233445566778899aabbccddeeff', 'hex')",
      "commitment = decode(repeat('ab', 32), 'hex')",
      "draw_at = draw_at + interval '1 minute'",
      "draw_no = 9",
      "ticket_price = 11",
      "opened_at = opened_at - interval '1 minute'",
    ]) {
      await expectRefused(upd(o.orgId, id, set), "55000", G);
    }
  });

  it("on an open draw, carry_in and seed_added may change", async () => {
    const o = await org();
    const id = await draw(o.orgId);
    await upd(o.orgId, id, "carry_in = 500, seed_added = 1000");
    const { rows } = await pool.query(
      "select carry_in, seed_added from lottery_draws where org_id = $1 and id = $2",
      [o.orgId, id],
    );
    expect(rows[0]).toEqual({ carry_in: 500, seed_added: 1000 });
  });

  it("open -> settled with the result columns (and a carry change) is accepted; with number, salt or commitment changed too it is refused", async () => {
    const o = await org();
    await upd(o.orgId, await draw(o.orgId, { drawNo: 1 }), settleSet);
    await upd(
      o.orgId,
      await draw(o.orgId, { drawNo: 3 }),
      `${settleSet}, carry_in = 5, seed_added = 7`,
    );
    const id = await draw(o.orgId, { drawNo: 2 });
    await expectRefused(upd(o.orgId, id, `${settleSet}, number = 8`), "55000", G);
    await expectRefused(
      upd(o.orgId, id, `${settleSet}, salt = decode('00112233445566778899aabbccddeeff', 'hex')`),
      "55000",
      G,
    );
    await expectRefused(
      upd(o.orgId, id, `${settleSet}, commitment = decode(repeat('ab', 32), 'hex')`),
      "55000",
      G,
    );
  });

  it("a settled draw cannot change (result, carry, anything); settled -> open refused", async () => {
    const o = await org();
    const id = await draw(o.orgId);
    await upd(o.orgId, id, settleSet);
    await expectRefused(upd(o.orgId, id, "jackpot = 11, remainder_out = 11"), "55000", G);
    await expectRefused(upd(o.orgId, id, "carry_in = 5"), "55000", G);
    await expectRefused(upd(o.orgId, id, "number = 8"), "55000", G);
    await expectRefused(
      upd(
        o.orgId,
        id,
        `status = 'open', jackpot = null, winning_ticket_count = null, prize_per_ticket = null,
         remainder_out = null, settled_at = null`,
      ),
      "55000",
      G,
    );
  });

  it("delete and truncate (in a rolled-back transaction) -> 55000", async () => {
    const o = await org();
    const id = await draw(o.orgId);
    await expectRefused(
      pool.query("delete from lottery_draws where org_id = $1 and id = $2", [o.orgId, id]),
      "55000",
      G,
    );
    const c = await pool.connect();
    try {
      await c.query("begin");
      await expectRefused(c.query("truncate lottery_draws, lottery_tickets"), "55000");
    } finally {
      await c.query("rollback");
      c.release();
    }
    const { rows } = await pool.query("select 1 from lottery_draws where org_id = $1", [o.orgId]);
    expect(rows).toHaveLength(1);
  });
});

describe("lottery_tickets (db)", () => {
  it("a valid ticket with its lottery_ticket ledger row (ref = ticket id) inserts", async () => {
    const o = await org();
    const drawId = await draw(o.orgId);
    const id = await ticket(o.orgId, drawId, o.memberId);
    const { rows } = await pool.query(
      `select t.status, l.source, l.ref::text as ref, l.amount
         from lottery_tickets t join points_ledger l on l.org_id = t.org_id and l.id = t.ledger_id
        where t.org_id = $1 and t.id = $2`,
      [o.orgId, id],
    );
    expect(rows).toEqual([{ status: "active", source: "lottery_ticket", ref: id, amount: -10 }]);
  });

  it("number -1 and 1000 refused; price_paid 0 and 1001 refused; status 'void' refused", async () => {
    const o = await org();
    const drawId = await draw(o.orgId);
    for (const number of [-1, 1000]) {
      await expectRefused(
        ticket(o.orgId, drawId, o.memberId, { number }),
        "23514",
        "lottery_tickets_number_check",
      );
    }
    // price_paid 0 cannot be reached: its debit (amount 0) is refused by the ledger first
    await expectRefused(
      ticket(o.orgId, drawId, o.memberId, { price: 1001 }),
      "23514",
      "lottery_tickets_price_check",
    );
    await expectRefused(
      ticket(o.orgId, drawId, o.memberId, { status: "void" }),
      "23514",
      "lottery_tickets_status_check",
    );
  });

  it("same member and number twice in one draw -> lottery_tickets_org_draw_member_number_key; another member same number accepted", async () => {
    const o = await org();
    const other = await addMember(pool, o.orgId);
    const drawId = await draw(o.orgId);
    await ticket(o.orgId, drawId, o.memberId, { number: 42 });
    await expectRefused(
      ticket(o.orgId, drawId, o.memberId, { number: 42 }),
      "23505",
      "lottery_tickets_org_draw_member_number_key",
    );
    await ticket(o.orgId, drawId, other, { number: 42 });
  });

  it("same (member, request_id, number) twice -> lottery_tickets_org_member_request_number_key; same request with another number accepted", async () => {
    const o = await org();
    const requestId = randomUUID();
    const d1 = await draw(o.orgId, { drawNo: 1 });
    const d2 = await draw(o.orgId, { drawNo: 2 });
    await ticket(o.orgId, d1, o.memberId, { number: 1, requestId });
    await expectRefused(
      ticket(o.orgId, d2, o.memberId, { number: 1, requestId }),
      "23505",
      "lottery_tickets_org_member_request_number_key",
    );
    await ticket(o.orgId, d1, o.memberId, { number: 2, requestId });
  });

  it("two tickets on one ledger row: the second is refused (ref is the first ticket's id) -> lottery_tickets_ledger_match", async () => {
    const o = await org();
    const drawId = await draw(o.orgId);
    const id = randomUUID();
    const ledgerId = await ledger(o.orgId, o.memberId, id);
    await ticket(o.orgId, drawId, o.memberId, { id, number: 1, ledgerId });
    await expectRefused(
      ticket(o.orgId, drawId, o.memberId, { number: 2, ledgerId }),
      "23514",
      "lottery_tickets_ledger_match",
    );
  });

  describe("ticket debit tie", () => {
    const grantRow = async (orgId: string, memberId: string, ref: string, amount: number) =>
      (
        await pool.query(
          `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor, earn_month)
           values ($1, $2, $3, 'grant', $4, 'because', 'system', '2000-01-01') returning id`,
          [orgId, memberId, amount, ref],
        )
      ).rows[0].id as string;

    it("another member's ledger row, a grant row, a wrong amount and a wrong ref -> 23514 lottery_tickets_ledger_match", async () => {
      const o = await org();
      const other = await addMember(pool, o.orgId);
      const drawId = await draw(o.orgId);
      const refused = (id: string, ledgerId: string, price = 10) =>
        expectRefused(
          ticket(o.orgId, drawId, o.memberId, { id, ledgerId, price }),
          "23514",
          "lottery_tickets_ledger_match",
        );
      let id = randomUUID();
      await refused(id, await ledger(o.orgId, other, id));
      id = randomUUID();
      await refused(id, await grantRow(o.orgId, o.memberId, id, 10));
      id = randomUUID();
      await refused(id, await ledger(o.orgId, o.memberId, id, 9));
      id = randomUUID();
      await refused(id, await ledger(o.orgId, o.memberId, randomUUID()));
      await expectRefused(
        ticket(o.orgId, drawId, o.memberId, { ledgerId: randomUUID() }),
        "23514",
        "lottery_tickets_ledger_match",
      );
    });

    it("the matching debit is accepted", async () => {
      const o = await org();
      const drawId = await draw(o.orgId);
      await ticket(o.orgId, drawId, o.memberId, { price: 25 });
    });
  });

  it("guard: delete -> 55000 lottery_tickets_append_only; truncate (in a rolled-back transaction) -> 55000", async () => {
    const o = await org();
    const drawId = await draw(o.orgId);
    const id = await ticket(o.orgId, drawId, o.memberId);
    await expectRefused(
      pool.query("delete from lottery_tickets where org_id = $1 and id = $2", [o.orgId, id]),
      "55000",
      "lottery_tickets_append_only",
    );
    const c = await pool.connect();
    try {
      await c.query("begin");
      await expectRefused(
        c.query("truncate lottery_tickets"),
        "55000",
        "lottery_tickets_append_only",
      );
    } finally {
      await c.query("rollback");
      c.release();
    }
    const { rows } = await pool.query(
      "select count(*)::int as n from lottery_tickets where org_id = $1",
      [o.orgId],
    );
    expect(rows[0].n).toBe(1);
  });

  it("guard: active -> won and active -> lost accepted; won -> lost, active -> active, and changing number or price_paid refused 55000", async () => {
    const o = await org();
    const drawId = await draw(o.orgId);
    const won = await ticket(o.orgId, drawId, o.memberId, { number: 1 });
    const lost = await ticket(o.orgId, drawId, o.memberId, { number: 2 });
    const upd = (id: string, set: string) =>
      pool.query(`update lottery_tickets set ${set} where org_id = $1 and id = $2`, [o.orgId, id]);
    await upd(won, "status = 'won'");
    await upd(lost, "status = 'lost'");
    await expectRefused(upd(won, "status = 'lost'"), "55000", "lottery_tickets_append_only");
    const fresh = await ticket(o.orgId, drawId, o.memberId, { number: 3 });
    await expectRefused(upd(fresh, "status = 'active'"), "55000", "lottery_tickets_append_only");
    await expectRefused(upd(fresh, "number = 4"), "55000", "lottery_tickets_append_only");
    await expectRefused(upd(fresh, "price_paid = 11"), "55000", "lottery_tickets_append_only");
    await expectRefused(
      upd(fresh, "number = 4, status = 'won'"),
      "55000",
      "lottery_tickets_append_only",
    );
  });
});

describe("R6 org isolation (db)", () => {
  it("a ticket on another org's draw -> lottery_tickets_draw_fkey; another org's member or ledger row -> lottery_tickets_ledger_match", async () => {
    const a = await org();
    const b = await org();
    const drawA = await draw(a.orgId);
    const drawB = await draw(b.orgId);
    const ledgerB = await ledger(b.orgId, b.memberId, randomUUID());
    await expectRefused(ticket(a.orgId, drawB, a.memberId), "23503", "lottery_tickets_draw_fkey");
    const ledgerA = await ledger(a.orgId, a.memberId, randomUUID());
    await expectRefused(
      ticket(a.orgId, drawA, b.memberId, { ledgerId: ledgerA }),
      "23514",
      "lottery_tickets_ledger_match",
    );
    await expectRefused(
      ticket(a.orgId, drawA, a.memberId, { ledgerId: ledgerB }),
      "23514",
      "lottery_tickets_ledger_match",
    );
  });

  it("org-scoped selects of settings, draws and tickets return nothing for another org", async () => {
    const a = await org();
    const b = newOrg();
    await pool.query("insert into lottery_settings (org_id) values ($1)", [a.orgId]);
    const drawId = await draw(a.orgId);
    await ticket(a.orgId, drawId, a.memberId);
    for (const table of ["lottery_settings", "lottery_draws", "lottery_tickets"]) {
      const mine = await pool.query(`select count(*)::int as n from ${table} where org_id = $1`, [
        a.orgId,
      ]);
      const theirs = await pool.query(`select count(*)::int as n from ${table} where org_id = $1`, [
        b.orgId,
      ]);
      expect(mine.rows[0].n).toBe(1);
      expect(theirs.rows[0].n).toBe(0);
    }
  });

  it("the same draw_no, draw_at and ticket number in two orgs are accepted", async () => {
    const a = await org();
    const b = await org();
    const dA = await draw(a.orgId, { drawNo: 1 });
    const dB = await draw(b.orgId, { drawNo: 1 });
    await ticket(a.orgId, dA, a.memberId, { number: 9 });
    await ticket(b.orgId, dB, b.memberId, { number: 9 });
  });
});

describe("kiosk (db)", () => {
  const seed = (orgId: string, q: Q = pool) => q.query("select map_items_seed($1)", [orgId]);
  const place = (orgId: string, roomId: string, key: string, x = 0, q: Q = pool) =>
    q.query(
      `insert into layout_fixtures (org_id, room_id, kind, tile_x, tile_y, tile_rotation, sprite_key)
       values ($1, $2, null, $3, 0, 0, $4)`,
      [orgId, roomId, x, key],
    );
  async function seededOrg() {
    const o = newOrg();
    await seed(o.orgId);
    return { ...o, r1: await addRoom(pool, o.orgId, "K1"), r2: await addRoom(pool, o.orgId, "K2") };
  }

  it("map_items_seed gives a kiosk.lottery row: name kiosk lottery, group games, 2x1 (D214), not hidden, origin library, custom columns null", async () => {
    const o = await seededOrg();
    const { rows } = await pool.query(
      "select * from map_items where org_id = $1 and builtin_key = 'kiosk.lottery'",
      [o.orgId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: "kiosk lottery", group_name: "games", w: 2, h: 1 });
    expect(rows[0].hidden).toBe(false);
    for (const col of Object.keys(rows[0]).filter((c) => /^custom_/.test(c))) {
      expect(rows[0][col], col).toBeNull();
    }
  });

  describe("SIM-224 migration (20261217100000_lottery_kiosk_wide)", () => {
    const file = readFileSync("db/migrations/20261217100000_lottery_kiosk_wide.sql", "utf8");
    const gridRoom = async (orgId: string, code: string, gridW: number) => {
      const id = await addRoom(pool, orgId, code);
      await pool.query("update rooms set grid_w = $3, grid_h = 6 where org_id = $1 and id = $2", [
        orgId,
        id,
        gridW,
      ]);
      return id;
    };
    const putAt = (orgId: string, roomId: string, key: string, x: number) =>
      place(orgId, roomId, key, x);
    /** An org whose kiosk row is back at the 1 x 1 the previous image seeded. */
    async function oldOrg() {
      const o = newOrg();
      await seed(o.orgId);
      await pool.query(
        "update map_items set w = 1, h = 1 where org_id = $1 and builtin_key = 'kiosk.lottery'",
        [o.orgId],
      );
      return o;
    }
    const sizes = async (c: pg.PoolClient, orgId: string) =>
      (
        await c.query(
          "select builtin_key, w, h from map_items where org_id = $1 order by builtin_key",
          [orgId],
        )
      ).rows;
    async function inTx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
      const c = await pool.connect();
      try {
        await c.query("begin");
        return await fn(c);
      } finally {
        await c.query("rollback");
        c.release();
      }
    }

    it("an org at 1x1 becomes 2x1; other items and other orgs unchanged; whiteboard stays 2x1; a second run changes nothing", async () => {
      const a = await oldOrg();
      const b = await oldOrg();
      await pool.query(
        "update map_items set name = 'my kiosk' where org_id = $2 and builtin_key = $1",
        ["kiosk.lottery", b.orgId],
      );
      const before = await inTx((c) => sizes(c, a.orgId));
      await inTx(async (c) => {
        await c.query(file);
        const after = await sizes(c, a.orgId);
        const k = after.find((r) => r.builtin_key === "kiosk.lottery");
        expect([k.w, k.h]).toEqual([2, 1]);
        expect(after.find((r) => r.builtin_key === "whiteboard")).toMatchObject({ w: 2, h: 1 });
        expect(after.filter((r) => r.builtin_key !== "kiosk.lottery")).toEqual(
          before.filter((r) => r.builtin_key !== "kiosk.lottery"),
        );
        const renamed = await c.query(
          "select name, w, h from map_items where org_id = $1 and builtin_key = 'kiosk.lottery'",
          [b.orgId],
        );
        expect(renamed.rows[0]).toEqual({ name: "my kiosk", w: 2, h: 1 });
        const stamp = (
          await c.query(
            "select updated_at from map_items where org_id = $1 and builtin_key = 'kiosk.lottery'",
            [a.orgId],
          )
        ).rows[0].updated_at;
        await c.query(file);
        const again = (
          await c.query(
            "select updated_at from map_items where org_id = $1 and builtin_key = 'kiosk.lottery'",
            [a.orgId],
          )
        ).rows[0].updated_at;
        expect(again).toEqual(stamp);
        expect(await sizes(c, a.orgId)).toEqual(after);
      });
    });

    it("a placed kiosk keeps tile_x/tile_y and layout_version; a kiosk whose right tile overlaps a jukebox is kept unchanged", async () => {
      const o = await oldOrg();
      const room = await gridRoom(o.orgId, "W1", 10);
      await putAt(o.orgId, room, "kiosk.lottery", 2);
      await putAt(o.orgId, room, "jukebox", 3);
      await inTx(async (c) => {
        await c.query(file);
        const f = await c.query(
          "select sprite_key, tile_x, tile_y from layout_fixtures where org_id = $1 order by tile_x",
          [o.orgId],
        );
        expect(f.rows).toEqual([
          { sprite_key: "kiosk.lottery", tile_x: 2, tile_y: 0 },
          { sprite_key: "jukebox", tile_x: 3, tile_y: 0 },
        ]);
        const r = await c.query("select layout_version from rooms where id = $1", [room]);
        expect(r.rows[0].layout_version).toBe(0);
      });
    });

    it("a kiosk on the last column (grid_w 5, x 4) moves to x 3 and its room's layout_version +1; grid_w 1 at x 0 is left unchanged", async () => {
      const o = await oldOrg();
      const edge = await gridRoom(o.orgId, "W2", 5);
      await putAt(o.orgId, edge, "kiosk.lottery", 4);
      const p = await oldOrg();
      const narrow = await gridRoom(p.orgId, "W3", 1);
      await putAt(p.orgId, narrow, "kiosk.lottery", 0);
      await inTx(async (c) => {
        await c.query(file);
        expect(
          (await c.query("select tile_x from layout_fixtures where room_id = $1", [edge])).rows[0]
            .tile_x,
        ).toBe(3);
        expect(
          (await c.query("select layout_version from rooms where id = $1", [edge])).rows[0]
            .layout_version,
        ).toBe(1);
        expect(
          (await c.query("select tile_x from layout_fixtures where room_id = $1", [narrow])).rows[0]
            .tile_x,
        ).toBe(0);
        expect(
          (await c.query("select layout_version from rooms where id = $1", [narrow])).rows[0]
            .layout_version,
        ).toBe(0);
        await c.query(file);
        expect(
          (await c.query("select tile_x from layout_fixtures where room_id = $1", [edge])).rows[0]
            .tile_x,
        ).toBe(3);
      });
    });
  });

  it("two placed kiosk.lottery fixtures in two rooms of one org -> layout_fixtures_org_kiosk_lottery_key; another org places its own", async () => {
    const o = await seededOrg();
    await place(o.orgId, o.r1, "kiosk.lottery");
    await expectRefused(
      place(o.orgId, o.r2, "kiosk.lottery"),
      "23505",
      "layout_fixtures_org_kiosk_lottery_key",
    );
    const other = await seededOrg();
    await place(other.orgId, other.r1, "kiosk.lottery");
  });

  it("delete then insert in one transaction (the move) succeeds", async () => {
    const o = await seededOrg();
    await place(o.orgId, o.r1, "kiosk.lottery");
    const c = await pool.connect();
    try {
      await c.query("begin");
      await c.query(
        "delete from layout_fixtures where org_id = $1 and sprite_key = 'kiosk.lottery'",
        [o.orgId],
      );
      await place(o.orgId, o.r2, "kiosk.lottery", 0, c);
      await c.query("commit");
    } catch (e) {
      await c.query("rollback");
      throw e;
    } finally {
      c.release();
    }
    const { rows } = await pool.query(
      "select room_id from layout_fixtures where org_id = $1 and sprite_key = 'kiosk.lottery'",
      [o.orgId],
    );
    expect(rows).toEqual([{ room_id: o.r2 }]);
  });

  it("two concurrent transactions place a kiosk in two rooms: exactly one commits, the other gets 23505", async () => {
    const o = await seededOrg();
    const c1 = await pool.connect();
    const c2 = await pool.connect();
    try {
      await c1.query("begin");
      await c2.query("begin");
      await place(o.orgId, o.r1, "kiosk.lottery", 0, c1);
      const second = place(o.orgId, o.r2, "kiosk.lottery", 0, c2).then(
        () => null,
        (e) => e as { code?: string; constraint?: string },
      );
      expect(await waitForLockWait(pool, 5000)).toBe(true);
      await c1.query("commit");
      const err = await second;
      expect(err?.code).toBe("23505");
      expect(err?.constraint).toBe("layout_fixtures_org_kiosk_lottery_key");
      await c2.query("rollback");
    } finally {
      c1.release();
      c2.release();
    }
    const { rows } = await pool.query(
      "select count(*)::int as n from layout_fixtures where org_id = $1 and sprite_key = 'kiosk.lottery'",
      [o.orgId],
    );
    expect(rows[0].n).toBe(1);
  });

  it("other sprite keys (two jukeboxes in two rooms) and legacy fixtures (null sprite_key) are unaffected", async () => {
    const o = await seededOrg();
    await place(o.orgId, o.r1, "jukebox");
    await place(o.orgId, o.r2, "jukebox");
    for (const room of [o.r1, o.r2]) {
      await pool.query(
        "insert into layout_fixtures (org_id, room_id, kind) values ($1, $2, 'door')",
        [o.orgId, room],
      );
    }
    const { rows } = await pool.query(
      "select count(*)::int as n from layout_fixtures where org_id = $1 and (sprite_key = 'jukebox' or sprite_key is null)",
      [o.orgId],
    );
    expect(rows[0].n).toBe(4);
  });
});

describe("notifications kind (db)", () => {
  it("lottery_result with entity type points accepted; kudos_received accepted; 'lottery_other' refused 23514 notifications_kind_check", async () => {
    const o = await org();
    const insert = (kind: string) =>
      pool.query(
        `insert into notifications (org_id, member_id, kind, entity_type, entity_id, payload)
         values ($1, $2, $3, 'points', $4, '{}'::jsonb)`,
        [o.orgId, o.memberId, kind, randomUUID()],
      );
    await insert("lottery_result");
    await insert("kudos_received");
    await expectRefused(insert("lottery_other"), "23514", "notifications_kind_check");
  });
});

describe("SIM-234 any-order schema (db)", () => {
  const T = "2026-12-20T12:00:00Z";
  // The previous image's SQL, verbatim (settle.ts:136-138 and settle.ts:170-171; $1 = org id as orgQuery adds it).
  const PREV_DRAW_SETTLE = `update lottery_draws set status = 'settled', jackpot = $3, winning_ticket_count = $4, prize_per_ticket = $5,
         remainder_out = $6, settled_at = $2, carry_in = $7, seed_added = $8
       where org_id = $1 and id = $9 and status = 'open' returning id`;
  const PREV_TICKET_SETTLE = `update lottery_tickets set status = case when number = $3 then 'won' else 'lost' end
       where org_id = $1 and draw_id = $2 and status = 'active'`;
  const prevDrawSettle = (orgId: string, id: string, q: Q = pool) =>
    q.query(PREV_DRAW_SETTLE, [orgId, T, 10, 0, 0, 10, 0, 0, id]);
  const prevTicketSettle = (orgId: string, drawId: string, n: number, q: Q = pool) =>
    q.query(PREV_TICKET_SETTLE, [orgId, drawId, n]);

  const anyDraw = (orgId: string, drawNo = 1, prize = 100) =>
    draw(orgId, { drawNo, matchRule: "any_order", twoDigitPrize: prize });
  const anyTicket = (orgId: string, drawId: string, memberId: string, set: string) =>
    ticket(orgId, drawId, memberId, { number: Number(set), digitSet: set });
  const drawUpd = (orgId: string, id: string, set: string) =>
    pool.query(`update lottery_draws set ${set} where org_id = $1 and id = $2`, [orgId, id]);
  const tUpd = (orgId: string, id: string, set: string) =>
    pool.query(`update lottery_tickets set ${set} where org_id = $1 and id = $2`, [orgId, id]);
  const settleSet = `status = 'settled', jackpot = 10, winning_ticket_count = 0, prize_per_ticket = 0,
    remainder_out = 10, settled_at = now()`;
  const DG = "lottery_draws_append_only";
  const TG = "lottery_tickets_append_only";
  const DC = "lottery_draws_two_digit_check";
  const MC = "lottery_tickets_digits_matched_check";

  it("settings: insert (org_id) gives two_digit_prize 100; 0 and 10000 accepted; -1 and 10001 -> lottery_settings_two_digit_prize_check", async () => {
    const { orgId } = newOrg();
    await pool.query("insert into lottery_settings (org_id) values ($1)", [orgId]);
    const { rows } = await pool.query(
      "select two_digit_prize from lottery_settings where org_id = $1",
      [orgId],
    );
    expect(rows[0].two_digit_prize).toBe(100);
    const ins = (v: number) =>
      pool.query("insert into lottery_settings (org_id, two_digit_prize) values ($1, $2)", [
        newOrg().orgId,
        v,
      ]);
    await ins(0);
    await ins(10000);
    for (const bad of [-1, 10001]) {
      await expectRefused(ins(bad), "23514", "lottery_settings_two_digit_prize_check");
    }
  });

  it("previous image: open, buy and exact settle (verbatim SQL) still work; new columns stay null/exact", async () => {
    const o = await org();
    const id = await draw(o.orgId, { drawNo: 1 });
    await ticket(o.orgId, id, o.memberId, { number: 7 });
    await ticket(o.orgId, id, o.memberId, { number: 5 });
    const open = await pool.query(
      `select match_rule, two_digit_prize, two_digit_ticket_count, two_digit_total_paid from lottery_draws
        where org_id = $1 and id = $2`,
      [o.orgId, id],
    );
    expect(open.rows[0]).toEqual({
      match_rule: "exact",
      two_digit_prize: 0,
      two_digit_ticket_count: null,
      two_digit_total_paid: null,
    });
    const t = await pool.query(
      "select digit_set, digits_matched from lottery_tickets where org_id = $1 and draw_id = $2",
      [o.orgId, id],
    );
    expect(t.rows).toEqual([
      { digit_set: null, digits_matched: null },
      { digit_set: null, digits_matched: null },
    ]);
    expect((await prevDrawSettle(o.orgId, id)).rowCount).toBe(1);
    await prevTicketSettle(o.orgId, id, 7);
    const after = await pool.query(
      `select status, digit_set, digits_matched from lottery_tickets where org_id = $1 and draw_id = $2
        order by number`,
      [o.orgId, id],
    );
    expect(after.rows.map((r) => r.status)).toEqual(["lost", "won"]);
    expect(after.rows.every((r) => r.digit_set === null && r.digits_matched === null)).toBe(true);
    const d = await pool.query(
      `select status, two_digit_ticket_count, two_digit_total_paid from lottery_draws
        where org_id = $1 and id = $2`,
      [o.orgId, id],
    );
    expect(d.rows[0]).toEqual({
      status: "settled",
      two_digit_ticket_count: null,
      two_digit_total_paid: null,
    });
  });

  it("draws: any_order with prize 0 and 100 accepted; bad match_rule, prize bounds, exact with a prize, open with count 0 refused", async () => {
    const o = await org();
    await anyDraw(o.orgId, 1, 0);
    await anyDraw(o.orgId, 2, 100);
    await expectRefused(
      draw(o.orgId, { drawNo: 3, matchRule: "random" }),
      "23514",
      "lottery_draws_match_rule_check",
    );
    for (const bad of [-1, 10001]) {
      await expectRefused(
        draw(o.orgId, { drawNo: 3, matchRule: "any_order", twoDigitPrize: bad }),
        "23514",
        "lottery_draws_two_digit_prize_check",
      );
    }
    await expectRefused(
      draw(o.orgId, { drawNo: 3, matchRule: "exact", twoDigitPrize: 100 }),
      "23514",
      DC,
    );
    for (const cols of ["0, 0", "0, null"]) {
      await expectRefused(
        pool.query(
          `insert into lottery_draws (org_id, draw_no, opened_at, sales_close_at, draw_at, ticket_price,
             commitment, number, salt, match_rule, two_digit_prize, two_digit_ticket_count, two_digit_total_paid)
           values ($1, 3, $2, $3, $4, 10, $5, 7, $6, 'any_order', 100, ${cols})`,
          [o.orgId, at(480), at(719), at(720), Buffer.alloc(32), Buffer.alloc(16)],
        ),
        "23514",
        DC,
      );
    }
  });

  it("draw guard: match_rule and two_digit_prize frozen on an open draw and across open -> settled -> 55000", async () => {
    const o = await org();
    const id = await anyDraw(o.orgId);
    for (const set of [
      "match_rule = 'exact'",
      "two_digit_prize = 0",
      "two_digit_prize = 50",
      "match_rule = 'exact', two_digit_prize = 0",
    ]) {
      await expectRefused(drawUpd(o.orgId, id, set), "55000", DG);
    }
    const ex = await draw(o.orgId, { drawNo: 2 });
    await expectRefused(drawUpd(o.orgId, ex, "match_rule = 'any_order'"), "55000", DG);
    await expectRefused(
      drawUpd(
        o.orgId,
        id,
        `${settleSet}, two_digit_ticket_count = 0, two_digit_total_paid = 0, two_digit_prize = 50`,
      ),
      "55000",
      DG,
    );
    await expectRefused(
      drawUpd(
        o.orgId,
        ex,
        `${settleSet}, match_rule = 'any_order', two_digit_ticket_count = 0, two_digit_total_paid = 0`,
      ),
      "55000",
      DG,
    );
  });

  it("any_order settle: count 3 / total 300 accepted; wrong total, count without total, later change refused", async () => {
    const o = await org();
    const bad = await anyDraw(o.orgId, 1);
    await expectRefused(
      drawUpd(o.orgId, bad, `${settleSet}, two_digit_ticket_count = 3, two_digit_total_paid = 299`),
      "23514",
      DC,
    );
    await expectRefused(
      drawUpd(o.orgId, bad, `${settleSet}, two_digit_ticket_count = 3`),
      "23514",
      DC,
    );
    await drawUpd(
      o.orgId,
      bad,
      `${settleSet}, two_digit_ticket_count = 3, two_digit_total_paid = 300`,
    );
    await expectRefused(drawUpd(o.orgId, bad, "two_digit_ticket_count = 4"), "55000", DG);
    await expectRefused(drawUpd(o.orgId, bad, "two_digit_total_paid = 400"), "55000", DG);
  });

  it("previous image settle SQL on an any_order draw -> 23514 lottery_draws_any_order_settled; the transaction aborts, draw stays open, tickets active", async () => {
    const o = await org();
    const id = await anyDraw(o.orgId);
    await anyTicket(o.orgId, id, o.memberId, "158");
    await expectRefused(prevDrawSettle(o.orgId, id), "23514", "lottery_draws_any_order_settled");
    const c = await pool.connect();
    try {
      await c.query("begin");
      await expectRefused(
        prevDrawSettle(o.orgId, id, c),
        "23514",
        "lottery_draws_any_order_settled",
      );
      await expectRefused(prevTicketSettle(o.orgId, id, 158, c), "25P02");
      await c.query("rollback");
    } finally {
      c.release();
    }
    const d = await pool.query("select status from lottery_draws where org_id = $1 and id = $2", [
      o.orgId,
      id,
    ]);
    expect(d.rows[0].status).toBe("open");
    const t = await pool.query(
      "select status from lottery_tickets where org_id = $1 and draw_id = $2",
      [o.orgId, id],
    );
    expect(t.rows).toEqual([{ status: "active" }]);
  });

  it("previous image ticket settle on an any_order ticket -> 23514 lottery_tickets_digits_matched_check", async () => {
    const o = await org();
    const id = await anyDraw(o.orgId);
    await anyTicket(o.orgId, id, o.memberId, "158");
    await expectRefused(prevTicketSettle(o.orgId, id, 158), "23514", MC);
    await expectRefused(prevTicketSettle(o.orgId, id, 1), "23514", MC);
  });

  it("exact settle: null/null and 0/0 accepted; count 1 total 0 refused", async () => {
    const o = await org();
    const a = await draw(o.orgId, { drawNo: 1 });
    await drawUpd(o.orgId, a, settleSet);
    const b = await draw(o.orgId, { drawNo: 2 });
    await drawUpd(o.orgId, b, `${settleSet}, two_digit_ticket_count = 0, two_digit_total_paid = 0`);
    const c = await draw(o.orgId, { drawNo: 3 });
    await expectRefused(
      drawUpd(o.orgId, c, `${settleSet}, two_digit_ticket_count = 1, two_digit_total_paid = 0`),
      "23514",
      DC,
    );
  });

  it("bigint total: prize 10000 x 300000 tickets = 3000000000 accepted and read back as a string", async () => {
    const o = await org();
    const id = await anyDraw(o.orgId, 1, 10000);
    await drawUpd(
      o.orgId,
      id,
      `${settleSet}, two_digit_ticket_count = 300000, two_digit_total_paid = 3000000000`,
    );
    const { rows } = await pool.query(
      "select two_digit_total_paid from lottery_draws where org_id = $1 and id = $2",
      [o.orgId, id],
    );
    expect(rows[0].two_digit_total_paid).toBe("3000000000");
  });

  it("tickets on any_order: sorted digit sets accepted; unsorted, mismatched number, wrong shape -> lottery_tickets_digit_set_check", async () => {
    const o = await org();
    const id = await anyDraw(o.orgId);
    await anyTicket(o.orgId, id, o.memberId, "158");
    await anyTicket(o.orgId, id, o.memberId, "015");
    for (const [number, digitSet] of [
      [185, "185"],
      [581, "158"],
      [15, "15"],
      [15, "abc"],
    ] as const) {
      await expectRefused(
        ticket(o.orgId, id, o.memberId, { number, digitSet }),
        "23514",
        "lottery_tickets_digit_set_check",
      );
    }
  });

  it("same member + digit set twice on an any_order draw -> 23505; another member, another draw accepted", async () => {
    const o = await org();
    const other = await addMember(pool, o.orgId);
    const id = await anyDraw(o.orgId, 1);
    const id2 = await anyDraw(o.orgId, 2);
    await anyTicket(o.orgId, id, o.memberId, "158");
    const e = await anyTicket(o.orgId, id, o.memberId, "158").then(
      () => null,
      (err) => err as { code?: string; constraint?: string },
    );
    expect(e?.code).toBe("23505");
    expect([
      "lottery_tickets_org_draw_member_digit_set_key",
      "lottery_tickets_org_draw_member_number_key",
    ]).toContain(e?.constraint);
    await anyTicket(o.orgId, id, other, "158");
    await anyTicket(o.orgId, id2, o.memberId, "158");
  });

  it("exact: two tickets with the same number -> lottery_tickets_org_draw_member_number_key; many null digit sets accepted", async () => {
    const o = await org();
    const id = await draw(o.orgId);
    await ticket(o.orgId, id, o.memberId, { number: 1 });
    await ticket(o.orgId, id, o.memberId, { number: 2 });
    await ticket(o.orgId, id, o.memberId, { number: 3 });
    await expectRefused(
      ticket(o.orgId, id, o.memberId, { number: 1 }),
      "23505",
      "lottery_tickets_org_draw_member_number_key",
    );
  });

  it("match-rule insert backstop: no digit set on any_order, digit set on exact -> 23514; digit set on another org's draw -> 23503", async () => {
    const o = await org();
    const any = await anyDraw(o.orgId, 1);
    const ex = await draw(o.orgId, { drawNo: 2 });
    const M = "lottery_tickets_match_rule";
    await expectRefused(ticket(o.orgId, any, o.memberId, { number: 5 }), "23514", M);
    await expectRefused(
      ticket(o.orgId, ex, o.memberId, { number: 158, digitSet: "158" }),
      "23514",
      M,
    );
    const p = await org();
    await expectRefused(
      ticket(p.orgId, any, p.memberId, { number: 158, digitSet: "158" }),
      "23503",
      "lottery_tickets_draw_fkey",
    );
  });

  it("ticket guard: any_order active -> won_2 / won / lost accepted; won_2 -> lost, lost -> won_2, -> active, digit_set or digits_matched change refused", async () => {
    const o = await org();
    const id = await anyDraw(o.orgId);
    const mk = (set: string) => anyTicket(o.orgId, id, o.memberId, set);
    await tUpd(o.orgId, await mk("158"), "status = 'won_2', digits_matched = 2");
    await tUpd(o.orgId, await mk("159"), "status = 'won', digits_matched = 3");
    for (const m of [0, 1, 2]) {
      await tUpd(o.orgId, await mk(`00${m}`), `status = 'lost', digits_matched = ${m}`);
    }
    const w2 = await mk("234");
    await tUpd(o.orgId, w2, "status = 'won_2', digits_matched = 2");
    await expectRefused(tUpd(o.orgId, w2, "status = 'lost', digits_matched = 1"), "55000", TG);
    await expectRefused(tUpd(o.orgId, w2, "status = 'active', digits_matched = null"), "55000", TG);
    await expectRefused(tUpd(o.orgId, w2, "digits_matched = 3"), "55000", TG);
    await expectRefused(tUpd(o.orgId, w2, "digit_set = '235'"), "55000", TG);
    const lost = await mk("345");
    await tUpd(o.orgId, lost, "status = 'lost', digits_matched = 0");
    await expectRefused(tUpd(o.orgId, lost, "status = 'won_2', digits_matched = 2"), "55000", TG);
    const fresh = await mk("456");
    await expectRefused(
      tUpd(o.orgId, fresh, "status = 'won_2', digits_matched = 2, digit_set = '457', number = 457"),
      "55000",
      TG,
    );
  });

  it("status / digits_matched consistency: inconsistent pairs -> lottery_tickets_digits_matched_check; won_3 -> lottery_tickets_status_check", async () => {
    const o = await org();
    const id = await anyDraw(o.orgId);
    const mk = (set: string) => anyTicket(o.orgId, id, o.memberId, set);
    const bad = [
      "status = 'won_2', digits_matched = 3",
      "status = 'won', digits_matched = 2",
      "status = 'lost', digits_matched = 3",
      "status = 'won'",
      "status = 'won_2'",
    ];
    for (const [i, set] of bad.entries()) {
      await expectRefused(tUpd(o.orgId, await mk(`0${i + 1}9`), set), "23514", MC);
    }
    await expectRefused(
      ticket(o.orgId, id, o.memberId, { number: 567, digitSet: "567", digitsMatched: 0 }),
      "23514",
      MC,
    );
    const ex = await draw(o.orgId, { drawNo: 2 });
    await expectRefused(
      tUpd(
        o.orgId,
        await ticket(o.orgId, ex, o.memberId, { number: 1 }),
        "status = 'won_2', digits_matched = 2",
      ),
      "23514",
      MC,
    );
    await expectRefused(
      tUpd(
        o.orgId,
        await ticket(o.orgId, ex, o.memberId, { number: 2 }),
        "status = 'won', digits_matched = 3",
      ),
      "23514",
      MC,
    );
    await expectRefused(
      ticket(o.orgId, ex, o.memberId, { number: 3, status: "won_3" }),
      "23514",
      "lottery_tickets_status_check",
    );
  });
});

describe("SIM-243 interval minutes (db)", () => {
  const MIN_CHECK = "lottery_settings_interval_minutes_check";
  const hoursIns = (orgId: string, hours: number) =>
    pool.query("insert into lottery_settings (org_id, draw_interval_hours) values ($1, $2)", [
      orgId,
      hours,
    ]);
  const minutesIns = (orgId: string, minutes: number | null) =>
    pool.query("insert into lottery_settings (org_id, draw_interval_minutes) values ($1, $2)", [
      orgId,
      minutes,
    ]);

  it("insert (org_id) gives draw_interval_minutes null and schedule_anchor_at null", async () => {
    const { orgId } = newOrg();
    await pool.query("insert into lottery_settings (org_id) values ($1)", [orgId]);
    const { rows } = await pool.query(
      "select draw_interval_hours, draw_interval_minutes, schedule_anchor_at from lottery_settings where org_id = $1",
      [orgId],
    );
    expect(rows).toEqual([
      { draw_interval_hours: 4, draw_interval_minutes: null, schedule_anchor_at: null },
    ]);
  });

  it("columns: draw_interval_minutes integer nullable no default; schedule_anchor_at timestamptz nullable no default", async () => {
    const { rows } = await pool.query(
      `select column_name, data_type, is_nullable, column_default from information_schema.columns
        where table_schema = current_schema() and table_name = 'lottery_settings'
          and column_name in ('draw_interval_minutes', 'schedule_anchor_at') order by column_name`,
    );
    expect(rows).toEqual([
      {
        column_name: "draw_interval_minutes",
        data_type: "integer",
        is_nullable: "YES",
        column_default: null,
      },
      {
        column_name: "schedule_anchor_at",
        data_type: "timestamp with time zone",
        is_nullable: "YES",
        column_default: null,
      },
    ]);
  });

  it("minutes 1 and 1440 accepted; 0 and 1441 -> 23514 lottery_settings_interval_minutes_check; null accepted", async () => {
    await minutesIns(newOrg().orgId, 1);
    await minutesIns(newOrg().orgId, 1440);
    await minutesIns(newOrg().orgId, null);
    await expectRefused(minutesIns(newOrg().orgId, 0), "23514", MIN_CHECK);
    await expectRefused(minutesIns(newOrg().orgId, 1441), "23514", MIN_CHECK);
  });

  it("schedule_anchor_at accepts a timestamptz and null", async () => {
    const { orgId } = newOrg();
    await pool.query(
      "insert into lottery_settings (org_id, schedule_anchor_at) values ($1, '2026-12-20T09:30:00Z')",
      [orgId],
    );
    const get = async () =>
      (
        await pool.query("select schedule_anchor_at from lottery_settings where org_id = $1", [
          orgId,
        ])
      ).rows[0].schedule_anchor_at;
    expect((await get()).toISOString()).toBe("2026-12-20T09:30:00.000Z");
    await pool.query("update lottery_settings set schedule_anchor_at = null where org_id = $1", [
      orgId,
    ]);
    expect(await get()).toBeNull();
  });

  it("the migration's backfill statement sets minutes = hours x 60 for every allowed hour value and leaves a set value alone", async () => {
    const file = readFileSync("db/migrations/20261217170000_lottery_interval_minutes.sql", "utf8");
    const update = file.match(/^update lottery_settings[^;]*;/m)?.[0];
    expect(update).toBeTruthy();
    const hours = [1, 2, 3, 4, 6, 8, 12, 24];
    const orgs = hours.map((h) => ({ h, orgId: newOrg().orgId }));
    const kept = newOrg().orgId;
    for (const o of orgs) await hoursIns(o.orgId, o.h);
    await minutesIns(kept, 5);
    const c = await pool.connect();
    try {
      await c.query("begin");
      await c.query(update!);
      const { rows } = await c.query(
        "select org_id, draw_interval_hours as h, draw_interval_minutes as m from lottery_settings where org_id = any($1::uuid[])",
        [[...orgs.map((o) => o.orgId), kept]],
      );
      const byOrg = new Map(rows.map((r) => [r.org_id, r]));
      for (const o of orgs) expect(byOrg.get(o.orgId)).toMatchObject({ h: o.h, m: o.h * 60 });
      expect(byOrg.get(kept)).toMatchObject({ h: 4, m: 5 });
    } finally {
      await c.query("rollback");
      c.release();
    }
  });

  it("previous-image upsert (admin-settings SQL) inserts and updates with hours only; minutes stays as it was; hours 5 still refused by lottery_settings_interval_check", async () => {
    // The previous image's SQL, verbatim from admin-settings.ts (it never names the new columns).
    const UPSERT = `insert into lottery_settings (org_id, enabled, draw_interval_hours, ticket_price, starting_jackpot,
         show_winner_names, two_digit_prize, updated_by, updated_at)
       select o.org_id, $2, $3, $4, $5, $6, $7, $8::uuid, now()
       from (select $1::uuid as org_id) o where o.org_id = $1::uuid
       on conflict (org_id) do update set enabled = excluded.enabled,
         draw_interval_hours = excluded.draw_interval_hours, ticket_price = excluded.ticket_price,
         starting_jackpot = excluded.starting_jackpot, show_winner_names = excluded.show_winner_names,
         two_digit_prize = excluded.two_digit_prize,
         updated_by = excluded.updated_by, updated_at = excluded.updated_at`;
    const put = (orgId: string, hours: number) =>
      pool.query(UPSERT, [orgId, false, hours, 10, 1000, true, 100, randomUUID()]);
    const minutes = async (orgId: string) =>
      (
        await pool.query(
          "select draw_interval_hours as h, draw_interval_minutes as m from lottery_settings where org_id = $1",
          [orgId],
        )
      ).rows[0];
    const { orgId } = newOrg();
    await put(orgId, 8);
    expect(await minutes(orgId)).toEqual({ h: 8, m: null });
    await pool.query("update lottery_settings set draw_interval_minutes = 480 where org_id = $1", [
      orgId,
    ]);
    await put(orgId, 6);
    expect(await minutes(orgId)).toEqual({ h: 6, m: 480 });
    await expectRefused(put(orgId, 5), "23514", "lottery_settings_interval_check");
  });
});
