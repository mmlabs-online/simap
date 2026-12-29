import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { NEGATIVE_SOURCES, POINTS_SOURCES, type PointsSource } from "@/lib/points/sources";
import { earnMonthUtc7 } from "@/lib/points/month";
import {
  POINTS_DEFAULTS,
  POINTS_SETTINGS_COLUMNS,
  pointsSettingsFromRow,
} from "@/lib/points/settings";
import { readMemberBalance } from "./balance";
import { readPointsSettings } from "./settings";

let pool: pg.Pool;

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const SYSTEM = "system";
const NEGATIVE = NEGATIVE_SOURCES;

type Row = {
  orgId: string;
  memberId: string;
  source?: PointsSource;
  amount?: number;
  ref?: string;
  reason?: string | null;
  actor?: string;
  reverses?: string | null;
  createdAt?: string;
  earnMonth?: string;
};

async function insert(r: Row, q: Pick<pg.Pool, "query"> = pool): Promise<string> {
  const source = r.source ?? "grant";
  const needsReason = source === "grant" || source === "reversal";
  const res = await q.query(
    `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor, reverses, created_at, earn_month)
     values ($1, $2, $3, $4, $5, $6, $7, $8, coalesce($9::timestamptz, now()), coalesce($10::date, '2000-01-01'))
     returning id`,
    [
      r.orgId,
      r.memberId,
      r.amount ?? (NEGATIVE.includes(source) ? -5 : 5),
      source,
      r.ref ?? randomUUID(),
      r.reason === undefined ? (needsReason ? "because" : null) : r.reason,
      r.actor ?? SYSTEM,
      r.reverses ?? null,
      r.createdAt ?? null,
      r.earnMonth ?? null,
    ],
  );
  return res.rows[0].id;
}

async function expectRefused(p: Promise<unknown>, code: string, constraint: string) {
  const e = await p.then(
    () => null,
    (err) => err as { code?: string; constraint?: string },
  );
  expect(e, "statement was accepted").not.toBeNull();
  expect(e!.code).toBe(code);
  expect(e!.constraint).toBe(constraint);
}

async function fresh() {
  const { orgId, scope } = newOrg();
  const memberId = await addMember(pool, orgId);
  return { orgId, scope, memberId };
}

describe("points ledger constraints (db)", () => {
  it("amount 0 -> points_ledger_amount_check", async () => {
    const { orgId, memberId } = await fresh();
    await expectRefused(
      insert({ orgId, memberId, amount: 0 }),
      "23514",
      "points_ledger_amount_check",
    );
  });

  it("unknown source -> points_ledger_source_check", async () => {
    const { orgId, memberId } = await fresh();
    await expectRefused(
      insert({ orgId, memberId, source: "bonus" as PointsSource }),
      "23514",
      "points_ledger_source_check",
    );
  });

  it("reversal without reverses -> points_ledger_reversal_check", async () => {
    const { orgId, memberId } = await fresh();
    await expectRefused(
      insert({ orgId, memberId, source: "reversal" }),
      "23514",
      "points_ledger_reversal_check",
    );
  });

  it("duplicate (org, member, source, ref) -> key, also for grant and reversal", async () => {
    const { orgId, memberId } = await fresh();
    const ref = randomUUID();
    await insert({ orgId, memberId, source: "checkin_early", ref });
    await expectRefused(
      insert({ orgId, memberId, source: "checkin_early", ref }),
      "23505",
      "points_ledger_org_member_source_ref_key",
    );
    await insert({ orgId, memberId, source: "grant", ref });
    await expectRefused(
      insert({ orgId, memberId, source: "grant", ref }),
      "23505",
      "points_ledger_org_member_source_ref_key",
    );
    const g1 = await insert({ orgId, memberId, source: "grant" });
    const g2 = await insert({ orgId, memberId, source: "grant" });
    await insert({ orgId, memberId, source: "reversal", ref, reverses: g1, amount: -5 });
    await expectRefused(
      insert({ orgId, memberId, source: "reversal", ref, reverses: g2, amount: -5 }),
      "23505",
      "points_ledger_org_member_source_ref_key",
    );
  });

  it("UPDATE and DELETE -> 55000 points_ledger_append_only", async () => {
    const { orgId, memberId } = await fresh();
    const id = await insert({ orgId, memberId });
    await expectRefused(
      pool.query("update points_ledger set reason = 'x' where id = $1", [id]),
      "55000",
      "points_ledger_append_only",
    );
    await expectRefused(
      pool.query("delete from points_ledger where id = $1", [id]),
      "55000",
      "points_ledger_append_only",
    );
  });

  it("reversal rule: another member, a purchase, a reversal, a partial amount; second reversal; another org", async () => {
    const { orgId, memberId } = await fresh();
    const other = await addMember(pool, orgId);
    const grant = await insert({ orgId, memberId, source: "grant", amount: 20 });
    const rule = "points_ledger_reversal_rule";
    await expectRefused(
      insert({ orgId, memberId: other, source: "reversal", reverses: grant, amount: -20 }),
      "23514",
      rule,
    );
    const purchase = await insert({ orgId, memberId, source: "purchase", amount: -3 });
    await expectRefused(
      insert({ orgId, memberId, source: "reversal", reverses: purchase, amount: 3 }),
      "23514",
      rule,
    );
    await expectRefused(
      insert({ orgId, memberId, source: "reversal", reverses: grant, amount: -10 }),
      "23514",
      rule,
    );
    const rev = await insert({ orgId, memberId, source: "reversal", reverses: grant, amount: -20 });
    await expectRefused(
      insert({ orgId, memberId, source: "reversal", reverses: rev, amount: 20 }),
      "23514",
      rule,
    );
    await expectRefused(
      insert({ orgId, memberId, source: "reversal", reverses: grant, amount: -20 }),
      "23505",
      "points_ledger_org_reverses_key",
    );
    const b = await fresh();
    await expectRefused(
      insert({
        orgId: b.orgId,
        memberId: b.memberId,
        source: "reversal",
        reverses: grant,
        amount: -20,
      }),
      "23503",
      "points_ledger_reverses_fkey",
    );
  });
});

describe("earn month (db)", () => {
  it("created_at 2026-11-30T17:30:00Z gets 2026-12-01 and equals earnMonthUtc7; a supplied earn_month is overwritten", async () => {
    const { orgId, memberId } = await fresh();
    const createdAt = "2026-11-30T17:30:00Z";
    const id = await insert({ orgId, memberId, createdAt, earnMonth: "1999-09-01" });
    const { rows } = await pool.query(
      "select earn_month::text as m from points_ledger where id = $1",
      [id],
    );
    expect(rows[0].m).toBe("2026-12-01");
    expect(rows[0].m).toBe(earnMonthUtc7(new Date(createdAt)));
  });

  it("a December reversal of a November row stores 2026-11-01", async () => {
    const { orgId, memberId } = await fresh();
    const g = await insert({ orgId, memberId, createdAt: "2026-11-10T05:00:00Z" });
    const r = await insert({
      orgId,
      memberId,
      source: "reversal",
      reverses: g,
      amount: -5,
      createdAt: "2026-12-05T05:00:00Z",
    });
    const { rows } = await pool.query(
      "select earn_month::text as m from points_ledger where id = $1",
      [r],
    );
    expect(rows[0].m).toBe("2026-11-01");
  });
});

describe("idempotency key (db)", () => {
  it("each source: a second insert on conflict do nothing returns no row; other member or org accepted", async () => {
    const a = await fresh();
    const otherMember = await addMember(pool, a.orgId);
    const b = await fresh();
    for (const source of POINTS_SOURCES) {
      const ref = randomUUID();
      const base = { orgId: a.orgId, memberId: a.memberId, source, ref };
      let reverses: string | null = null;
      if (source === "reversal") {
        reverses = await insert({ orgId: a.orgId, memberId: a.memberId, source: "grant" });
      }
      const first = await insert({
        ...base,
        reverses,
        amount: source === "reversal" ? -5 : undefined,
      });
      expect(first).toBeTruthy();
      const again = await pool.query(
        `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor, reverses, earn_month)
         values ($1, $2, $3, $4, $5, $6, 'system', $7, '2000-01-01')
         on conflict (org_id, member_id, source, ref) do nothing returning id`,
        [a.orgId, a.memberId, NEGATIVE.includes(source) ? -5 : 5, source, ref, "because", reverses],
      );
      expect(again.rows).toHaveLength(0);
      if (source !== "reversal") {
        await insert({ orgId: a.orgId, memberId: otherMember, source, ref });
        await insert({ orgId: b.orgId, memberId: b.memberId, source, ref });
      }
    }
  });
});

describe("member balance (db)", () => {
  const NOV = "2026-11-10T05:00:00Z";
  const DEC = "2026-12-05T05:00:00Z";
  const nowDec = new Date("2026-12-09T00:00:00Z");
  const nowNov = new Date("2026-11-20T00:00:00Z");

  it("grant, auto, purchase and reversal rows: spend, earned all time, earned this month", async () => {
    const { orgId, scope, memberId } = await fresh();
    const early = await insert({
      orgId,
      memberId,
      source: "checkin_early",
      amount: 5,
      createdAt: NOV,
    });
    await insert({ orgId, memberId, source: "grant", amount: 20, createdAt: DEC });
    await insert({ orgId, memberId, source: "purchase", amount: -10, createdAt: DEC });
    await insert({
      orgId,
      memberId,
      source: "reversal",
      reverses: early,
      amount: -5,
      createdAt: DEC,
    });
    expect(await readMemberBalance(pool, scope, memberId, nowDec)).toEqual({
      spend: 10,
      earnedAllTime: 20,
      earnedThisMonth: 20,
    });
    expect(await readMemberBalance(pool, scope, memberId, nowNov)).toEqual({
      spend: 10,
      earnedAllTime: 20,
      earnedThisMonth: 0,
    });
  });

  it("a November grant reversed in December lowers November only", async () => {
    const { orgId, scope, memberId } = await fresh();
    const g = await insert({ orgId, memberId, source: "grant", amount: 30, createdAt: NOV });
    await insert({ orgId, memberId, source: "reversal", reverses: g, amount: -30, createdAt: DEC });
    expect((await readMemberBalance(pool, scope, memberId, nowNov)).earnedThisMonth).toBe(0);
    const dec = await readMemberBalance(pool, scope, memberId, nowDec);
    expect(dec.earnedThisMonth).toBe(0);
    await insert({ orgId, memberId, source: "grant", amount: 7, createdAt: DEC });
    expect((await readMemberBalance(pool, scope, memberId, nowDec)).earnedThisMonth).toBe(7);
  });

  it("no rows -> zeros as numbers; another org's scope -> zeros", async () => {
    const a = await fresh();
    const empty = await readMemberBalance(pool, a.scope, a.memberId, nowDec);
    expect(empty).toEqual({ spend: 0, earnedThisMonth: 0, earnedAllTime: 0 });
    expect(typeof empty.spend).toBe("number");
    await insert({
      orgId: a.orgId,
      memberId: a.memberId,
      source: "grant",
      amount: 9,
      createdAt: DEC,
    });
    const b = newOrg();
    expect(await readMemberBalance(pool, b.scope, a.memberId, nowDec)).toEqual({
      spend: 0,
      earnedThisMonth: 0,
      earnedAllTime: 0,
    });
  });
});

describe("points settings (db)", () => {
  it("no row -> off + POINTS_DEFAULTS", async () => {
    const s = await readPointsSettings(pool, newOrg().scope);
    expect(s).toEqual(POINTS_DEFAULTS);
    expect(s.enabled).toBe(false);
  });

  it("insert (org_id) returning *: columns equal POINTS_DEFAULTS and the column map", async () => {
    const { orgId } = newOrg();
    const { rows } = await pool.query(
      "insert into points_settings (org_id) values ($1) returning *",
      [orgId],
    );
    expect(pointsSettingsFromRow(rows[0])).toEqual(POINTS_DEFAULTS);
    const mapped = Object.values(POINTS_SETTINGS_COLUMNS).sort();
    const actual = Object.keys(rows[0])
      .filter((c) => !["org_id", "updated_by", "updated_at"].includes(c))
      .sort();
    expect(actual).toEqual(mapped);
  });

  it("a stored row is read back", async () => {
    const { orgId, scope } = newOrg();
    await pool.query(
      "insert into points_settings (org_id, enabled, checkin_cutoff_minutes) values ($1, true, 480)",
      [orgId],
    );
    const s = await readPointsSettings(pool, scope);
    expect(s.enabled).toBe(true);
    expect(s.checkinCutoffMinutes).toBe(480);
    expect(s.kudosPoints).toBe(5);
  });
});

describe("music costs (db)", () => {
  const MUSIC = ["music_upload", "music_queue", "music_skip", "music_refund"] as const;

  it("music sources: right sign inserts, wrong sign -> points_ledger_sign_check", async () => {
    const { orgId, memberId } = await fresh();
    for (const source of MUSIC) {
      const right = source === "music_refund" ? 1 : -1;
      await insert({ orgId, memberId, source, amount: right });
      await expectRefused(
        insert({ orgId, memberId, source, amount: -right }),
        "23514",
        "points_ledger_sign_check",
      );
    }
  });

  it("reversal of each music row -> points_ledger_reversal_rule", async () => {
    const { orgId, memberId } = await fresh();
    for (const source of MUSIC) {
      const amount = source === "music_refund" ? 1 : -1;
      const id = await insert({ orgId, memberId, source, amount });
      await expectRefused(
        insert({ orgId, memberId, source: "reversal", reverses: id, amount: -amount }),
        "23514",
        "points_ledger_reversal_rule",
      );
    }
  });

  it("music price columns: defaults 1/1/2, 0 and 1000 accepted, -1 and 1001 refused", async () => {
    const { orgId } = newOrg();
    const { rows } = await pool.query(
      `insert into points_settings (org_id) values ($1)
       returning music_upload_price, music_queue_price, music_skip_price`,
      [orgId],
    );
    expect(rows[0]).toEqual({
      music_upload_price: 1,
      music_queue_price: 1,
      music_skip_price: 2,
    });
    for (const col of ["music_upload_price", "music_queue_price", "music_skip_price"]) {
      for (const ok of [0, 1000]) {
        await pool.query(`update points_settings set ${col} = $2 where org_id = $1`, [orgId, ok]);
      }
      for (const bad of [-1, 1001]) {
        await expectRefused(
          pool.query(`update points_settings set ${col} = $2 where org_id = $1`, [orgId, bad]),
          "23514",
          "points_settings_music_prices_check",
        );
      }
    }
  });

  it("music spend and refund rows change the spend balance only", async () => {
    const { orgId, scope, memberId } = await fresh();
    const at = "2026-12-05T05:00:00Z";
    const rows: [PointsSource, number][] = [
      ["grant", 10],
      ["purchase", -3],
      ["music_upload", -1],
      ["music_queue", -1],
      ["music_skip", -2],
      ["music_refund", 1],
    ];
    for (const [source, amount] of rows) {
      await insert({ orgId, memberId, source, amount, createdAt: at });
    }
    expect(
      await readMemberBalance(pool, scope, memberId, new Date("2026-12-09T00:00:00Z")),
    ).toEqual({ spend: 4, earnedAllTime: 10, earnedThisMonth: 10 });
  });
});

describe("lottery sources (db)", () => {
  it("lottery_ticket -10 and lottery_prize +25 insert; wrong signs -> points_ledger_sign_check", async () => {
    const { orgId, memberId } = await fresh();
    await insert({ orgId, memberId, source: "lottery_ticket", amount: -10 });
    await insert({ orgId, memberId, source: "lottery_prize", amount: 25 });
    await expectRefused(
      insert({ orgId, memberId, source: "lottery_ticket", amount: 10 }),
      "23514",
      "points_ledger_sign_check",
    );
    await expectRefused(
      insert({ orgId, memberId, source: "lottery_prize", amount: -25 }),
      "23514",
      "points_ledger_sign_check",
    );
  });

  it("reversal of a lottery_ticket or lottery_prize row -> points_ledger_reversal_rule; a grant reversal still works and keeps earn_month", async () => {
    const { orgId, memberId } = await fresh();
    for (const [source, amount] of [
      ["lottery_ticket", -10],
      ["lottery_prize", 25],
    ] as const) {
      const id = await insert({ orgId, memberId, source, amount });
      await expectRefused(
        insert({ orgId, memberId, source: "reversal", reverses: id, amount: -amount }),
        "23514",
        "points_ledger_reversal_rule",
      );
    }
    const grant = await insert({ orgId, memberId, amount: 20, createdAt: "2026-12-05T05:00:00Z" });
    const rev = await insert({ orgId, memberId, source: "reversal", reverses: grant, amount: -20 });
    const { rows } = await pool.query(
      "select earn_month::text as m from points_ledger where id = any($1)",
      [[grant, rev]],
    );
    expect(new Set(rows.map((r) => r.m))).toEqual(new Set(["2026-12-01"]));
  });

  it("duplicate (org, member, lottery_prize, ref = draw id) -> points_ledger_org_member_source_ref_key", async () => {
    const { orgId, memberId } = await fresh();
    const ref = randomUUID();
    await insert({ orgId, memberId, source: "lottery_prize", amount: 25, ref });
    await expectRefused(
      insert({ orgId, memberId, source: "lottery_prize", amount: 25, ref }),
      "23505",
      "points_ledger_org_member_source_ref_key",
    );
  });

  it("grant 10, lottery_ticket -10, lottery_prize +25 -> spend 25, earned all time 10, earned this month 10", async () => {
    const { orgId, scope, memberId } = await fresh();
    const at = "2026-12-05T05:00:00Z";
    for (const [source, amount] of [
      ["grant", 10],
      ["lottery_ticket", -10],
      ["lottery_prize", 25],
    ] as [PointsSource, number][]) {
      await insert({ orgId, memberId, source, amount, createdAt: at });
    }
    expect(
      await readMemberBalance(pool, scope, memberId, new Date("2026-12-09T00:00:00Z")),
    ).toEqual({ spend: 25, earnedAllTime: 10, earnedThisMonth: 10 });
  });
});

describe("battle sources (db)", () => {
  const BATTLE = ["battle_stake", "battle_payout", "battle_refund"] as const;

  it("right sign inserts, wrong sign -> points_ledger_sign_check, one per match, no reversal", async () => {
    const { orgId, memberId } = await fresh();
    for (const source of BATTLE) {
      const amount = source === "battle_stake" ? -10 : 10;
      const ref = randomUUID();
      const id = await insert({ orgId, memberId, source, amount, ref });
      await expectRefused(
        insert({ orgId, memberId, source, amount: -amount }),
        "23514",
        "points_ledger_sign_check",
      );
      await expectRefused(
        insert({ orgId, memberId, source, amount, ref }),
        "23505",
        "points_ledger_org_member_source_ref_key",
      );
      await expectRefused(
        insert({ orgId, memberId, source: "reversal", reverses: id, amount: -amount }),
        "23514",
        "points_ledger_reversal_rule",
      );
    }
  });

  it("battle rows: spend changes, earned does not", async () => {
    const { orgId, scope, memberId } = await fresh();
    const at = "2026-12-05T05:00:00Z";
    for (const [source, amount] of [
      ["grant", 50],
      ["battle_stake", -10],
      ["battle_payout", 20],
      ["battle_stake", -5],
      ["battle_refund", 5],
    ] as [PointsSource, number][]) {
      await insert({ orgId, memberId, source, amount, createdAt: at });
    }
    expect(
      await readMemberBalance(pool, scope, memberId, new Date("2026-12-09T00:00:00Z")),
    ).toEqual({ spend: 60, earnedAllTime: 50, earnedThisMonth: 50 });
  });
});

describe("xidach sources (db)", () => {
  const XIDACH = ["xidach_hold", "xidach_return"] as const;

  it("right sign inserts, wrong sign -> points_ledger_sign_check, one per reference, no reversal", async () => {
    const { orgId, memberId } = await fresh();
    for (const source of XIDACH) {
      const amount = source === "xidach_hold" ? -10 : 10;
      const ref = randomUUID();
      const id = await insert({ orgId, memberId, source, amount, ref });
      await expectRefused(
        insert({ orgId, memberId, source, amount: -amount }),
        "23514",
        "points_ledger_sign_check",
      );
      await expectRefused(
        insert({ orgId, memberId, source, amount, ref }),
        "23505",
        "points_ledger_org_member_source_ref_key",
      );
      await expectRefused(
        insert({ orgId, memberId, source: "reversal", reverses: id, amount: -amount }),
        "23514",
        "points_ledger_reversal_rule",
      );
    }
  });

  it("xidach rows: spend changes, earned does not; 2,000,000,000 fits either way", async () => {
    const { orgId, scope, memberId } = await fresh();
    const at = "2026-12-05T05:00:00Z";
    const read = () => readMemberBalance(pool, scope, memberId, new Date("2026-12-09T00:00:00Z"));
    for (const [source, amount] of [
      ["grant", 50],
      ["xidach_hold", -20],
      ["xidach_return", 35],
    ] as [PointsSource, number][]) {
      await insert({ orgId, memberId, source, amount, createdAt: at });
    }
    expect(await read()).toEqual({ spend: 65, earnedAllTime: 50, earnedThisMonth: 50 });
    await insert({ orgId, memberId, source: "xidach_return", amount: 2_000_000_000 });
    await insert({ orgId, memberId, source: "xidach_hold", amount: -2_000_000_000 });
    expect(await read()).toEqual({ spend: 65, earnedAllTime: 50, earnedThisMonth: 50 });
  });
});

describe("tug sources (db)", () => {
  const TUG = ["tug_play", "tug_reward"] as const;

  it("right sign inserts, wrong sign -> points_ledger_sign_check, one per play, no reversal", async () => {
    const { orgId, memberId } = await fresh();
    const ref = randomUUID();
    // Both sources share one ref, the play id.
    for (const source of TUG) {
      const amount = source === "tug_play" ? -50 : 100;
      const id = await insert({ orgId, memberId, source, amount, ref });
      await expectRefused(
        insert({ orgId, memberId, source, amount: -amount }),
        "23514",
        "points_ledger_sign_check",
      );
      await expectRefused(
        insert({ orgId, memberId, source, amount, ref }),
        "23505",
        "points_ledger_org_member_source_ref_key",
      );
      await expectRefused(
        insert({ orgId, memberId, source: "reversal", reverses: id, amount: -amount }),
        "23514",
        "points_ledger_reversal_rule",
      );
    }
  });

  it("tug rows: spend changes, earned does not", async () => {
    const { orgId, scope, memberId } = await fresh();
    const at = "2026-12-05T05:00:00Z";
    for (const [source, amount] of [
      ["grant", 60],
      ["tug_play", -50],
      ["tug_reward", 100],
    ] as [PointsSource, number][]) {
      await insert({ orgId, memberId, source, amount, createdAt: at });
    }
    expect(
      await readMemberBalance(pool, scope, memberId, new Date("2026-12-09T00:00:00Z")),
    ).toEqual({ spend: 110, earnedAllTime: 60, earnedThisMonth: 60 });
  });
});

describe("event hold sources (db)", () => {
  const HOLD = ["event_hold", "event_return"] as const;

  it("right sign inserts, wrong sign -> points_ledger_sign_check, one per hold, no reversal", async () => {
    const { orgId, memberId } = await fresh();
    for (const source of HOLD) {
      const amount = source === "event_hold" ? -10 : 10;
      const ref = randomUUID();
      const id = await insert({ orgId, memberId, source, amount, ref });
      await expectRefused(
        insert({ orgId, memberId, source, amount: -amount }),
        "23514",
        "points_ledger_sign_check",
      );
      await expectRefused(
        insert({ orgId, memberId, source, amount, ref }),
        "23505",
        "points_ledger_org_member_source_ref_key",
      );
      await expectRefused(
        insert({ orgId, memberId, source: "reversal", reverses: id, amount: -amount }),
        "23514",
        "points_ledger_reversal_rule",
      );
    }
  });

  it("hold rows: spend changes, earned does not", async () => {
    const { orgId, scope, memberId } = await fresh();
    const at = "2026-12-05T05:00:00Z";
    const now = new Date("2026-12-09T00:00:00Z");
    await insert({ orgId, memberId, source: "grant", amount: 50, createdAt: at });
    await insert({ orgId, memberId, source: "event_hold", amount: -50, createdAt: at });
    expect(await readMemberBalance(pool, scope, memberId, now)).toEqual({
      spend: 0,
      earnedAllTime: 50,
      earnedThisMonth: 50,
    });
    await insert({ orgId, memberId, source: "event_return", amount: 50, createdAt: at });
    expect(await readMemberBalance(pool, scope, memberId, now)).toEqual({
      spend: 50,
      earnedAllTime: 50,
      earnedThisMonth: 50,
    });
  });
});
