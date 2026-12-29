import { randomUUID } from "node:crypto";
import pg from "pg";
import { expect, inject } from "vitest";
import { playTugBot, TUG_BOTS } from "@/lib/tug/bots";
import { playTimes } from "@/lib/tug/play";
import { TUG_FEE, TUG_OPPONENTS, TUG_RULES_VERSION, type TugOpponentId } from "@/lib/tug/rules";
import type { PlayResultInput, StartPlayInput } from "@/lib/validate/tug";
import {
  createGridCache,
  createMoveLimiter,
  createPositionStore,
} from "@/server/realtime/positions";
import { sendResult, startPlay, type SendResult, type StartResult } from "@/server/tug/plays";
import { addRoom, newOrg } from "./fixtures";
import { enablePoints } from "./lottery";
import { addFighter, type Fighter, type World } from "./pet-battle";

// Tug-of-war DB fixtures (SIM-293), on the pet battle member fixtures. The machine sits at (5, 5) and is 2 x 1; a
// player stands at (5, 7), next to it. `available` is passed true here: `TUG_AVAILABLE` stays false until SIM-296.

export async function placeMachine(
  w: Pick<World, "pool" | "orgId">,
  roomId: string,
  x = 5,
  y = 5,
): Promise<void> {
  await w.pool.query("select map_items_seed($1)", [w.orgId]);
  await w.pool.query(
    `insert into layout_fixtures (org_id, room_id, kind, tile_x, tile_y, tile_rotation, sprite_key)
     values ($1, $2, null, $3, $4, 0, 'machine.tug')`,
    [w.orgId, roomId, x, y],
  );
}

export async function addMachineRoom(w: World, code: string): Promise<string> {
  const room = await addRoom(w.pool, w.orgId, code);
  await placeMachine(w, room);
  return room;
}

/** The stored switch, written directly: the service refuses turning it on. */
export async function tugSwitch(w: Pick<World, "pool" | "orgId">, enabled: boolean): Promise<void> {
  await w.pool.query(
    `insert into tug_settings (org_id, enabled) values ($1, $2)
     on conflict (org_id) do update set enabled = excluded.enabled`,
    [w.orgId, enabled],
  );
}

/** An org with cookies and tug-of-war on and one room with a machine. */
export async function tugWorld(pool: pg.Pool): Promise<World> {
  const { orgId, scope } = newOrg();
  await enablePoints(pool, orgId, true);
  const w: World = {
    pool,
    orgId,
    scope,
    room: "",
    deps: {
      store: createPositionStore({ now: () => Date.now() }),
      limiter: createMoveLimiter({ now: () => Date.now() }),
      grids: createGridCache(),
    },
    seq: 0,
  };
  await tugSwitch(w, true);
  w.room = await addMachineRoom(w, "T01");
  return w;
}

export const addPlayer = (w: World, o: { balance?: number; room?: string } = {}) =>
  addFighter(w, { ...o, pet: false });

export const startInput = (f: Fighter, o: Partial<StartPlayInput> = {}): StartPlayInput => ({
  requestId: randomUUID(),
  roomId: f.w.room,
  x: 5,
  y: 5,
  opponent: "cat",
  rulesVersion: TUG_RULES_VERSION,
  ...o,
});

export const start = (f: Fighter, o: Partial<StartPlayInput> = {}): Promise<StartResult> =>
  startPlay(f.w.pool, f.w.scope, f.caller, startInput(f, o), f.w.deps, true);

export const send = (f: Fighter, id: string, input: PlayResultInput): Promise<SendResult> =>
  sendResult(f.w.pool, f.w.scope, f.caller, id, input);

export const code = (r: StartResult | SendResult) => (r.ok ? r.status : r.code);

export function playOf(r: StartResult) {
  if (!r.ok) throw new Error(`refused: ${JSON.stringify(r)}`);
  return r.value.play;
}

export type Seeded = { id: string; seed: number; opponent: TugOpponentId; requestId: string };

export type SeedOptions = {
  opponent?: TugOpponentId;
  x?: number;
  y?: number;
  room?: string;
  seed?: number;
  rulesVersion?: number;
  /** Default: 30 s ago, or Monday 00:00 UTC+7 when that is later. */
  startedAt?: Date;
  resultUntil?: Date;
};

/** This week's Monday 00:00 (UTC+7). */
const WEEK_START = `date_trunc('week', clock_timestamp() at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh'`;

/** A "this week" play must be older than its match (18 s), so a run just after Monday 00:00 UTC+7 waits first. */
export async function awayFromMonday(pool: pg.Pool): Promise<void> {
  const { rows } = await pool.query(
    `select extract(epoch from clock_timestamp() - ${WEEK_START}) * 1000 as ms`,
  );
  const wait = 20_000 - Number(rows[0].ms);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
}

/** The later of this week's Monday 00:00 (UTC+7) and 30 s ago. */
async function recentStart(pool: pg.Pool): Promise<Date> {
  const { rows } = await pool.query(
    `select date_trunc('milliseconds', greatest(clock_timestamp() - interval '30 seconds', ${WEEK_START})) as t`,
  );
  return rows[0].t;
}

/** A running play with its fee row. Times are set at insert: the guard forbids changing them later. */
export async function seedPlay(f: Fighter, o: SeedOptions = {}): Promise<Seeded> {
  const { pool, orgId } = f.w;
  const opponent = TUG_OPPONENTS.find((t) => t.id === (o.opponent ?? "cat"))!;
  const startedAt = o.startedAt ?? (await recentStart(pool));
  const times = playTimes(startedAt);
  const seeded = {
    id: randomUUID(),
    seed: o.seed ?? 7,
    opponent: opponent.id,
    requestId: randomUUID(),
  };
  await pool.query(
    `insert into tug_plays (id, org_id, room_id, tile_x, tile_y, member_id, opponent, week, fee, reward, rules_version,
       seed, request_id, started_at, match_ends_at, result_until)
     values ($1, $2, $3, $4, $5, $6, $7, date_trunc('week', $8::timestamptz at time zone 'Asia/Ho_Chi_Minh')::date,
       $9, $10, $11, $12, $13, $8::timestamptz, $14, $15)`,
    [
      seeded.id,
      orgId,
      o.room ?? f.w.room,
      o.x ?? 5,
      o.y ?? 5,
      f.id,
      opponent.no,
      startedAt,
      TUG_FEE,
      opponent.reward,
      o.rulesVersion ?? TUG_RULES_VERSION,
      seeded.seed,
      seeded.requestId,
      times.matchEndsAt,
      o.resultUntil ?? times.resultUntil,
    ],
  );
  await pool.query(
    `insert into points_ledger (org_id, member_id, amount, source, ref, actor)
     values ($1, $2, $3, 'tug_play', $4, $5)`,
    [orgId, f.id, -TUG_FEE, seeded.id, f.sub],
  );
  return seeded;
}

/** A seeded play that was already won and paid. */
export async function seedPaidWin(f: Fighter, o: SeedOptions = {}): Promise<Seeded> {
  const p = await seedPlay(f, o);
  const reward = TUG_OPPONENTS.find((t) => t.id === p.opponent)!.reward;
  await f.w.pool.query(
    `update tug_plays set status = 'won', reward_paid = true, ended_at = started_at + interval '18 seconds',
       hold = false, input = '{}' where org_id = $1 and id = $2`,
    [f.w.orgId, p.id],
  );
  await f.w.pool.query(
    `insert into points_ledger (org_id, member_id, amount, source, ref, actor)
     values ($1, $2, $3, 'tug_reward', $4, 'system')`,
    [f.w.orgId, f.id, reward, p.id],
  );
  return p;
}

const bot = (p: Seeded, name: keyof typeof TUG_BOTS) =>
  playTugBot(TUG_BOTS[name], {
    version: TUG_RULES_VERSION,
    opponent: p.opponent,
    seed: p.seed,
  });

/** Input that beats this play's opponent with this seed. */
export function winning(p: Seeded, hold = false): PlayResultInput {
  const r = bot(p, hold ? "hold" : "react6");
  if (r.winner !== "member") throw new Error(`seed ${p.seed} does not win against ${p.opponent}`);
  return { hold, input: r.input };
}

export function losing(p: Seeded): PlayResultInput {
  const r = bot(p, "idle");
  if (r.winner !== "machine") throw new Error("idle should lose");
  return { hold: false, input: r.input };
}

export async function playRow(w: World, id: string) {
  return (
    await w.pool.query(
      `select status, reward_paid, hold, input, ended_at, match_ends_at from tug_plays where org_id = $1 and id = $2`,
      [w.orgId, id],
    )
  ).rows[0];
}

/** The org's tug-of-war ledger rows: `[member, source, amount, ref]`, sorted. */
export async function tugLedger(w: World): Promise<[string, string, number, string][]> {
  const { rows } = await w.pool.query(
    "select member_id, source, amount, ref from points_ledger where org_id = $1 and source like 'tug%'",
    [w.orgId],
  );
  return rows.map((r) => [r.member_id, r.source, r.amount, r.ref] as never).sort();
}

/**
 * The money check: every play has exactly one fee row, every paid play exactly one reward row, and no tug-of-war
 * ledger row lacks such a play.
 */
export async function moneyOk(w: World): Promise<void> {
  const { rows } = await w.pool.query(
    "select id, member_id, fee, reward, reward_paid from tug_plays where org_id = $1",
    [w.orgId],
  );
  const expected = rows
    .flatMap((p) => [
      [p.member_id, "tug_play", -p.fee, p.id],
      ...(p.reward_paid ? [[p.member_id, "tug_reward", p.reward, p.id]] : []),
    ])
    .sort();
  expect(await tugLedger(w)).toEqual(expected);
}

export async function tugCounts(w: World) {
  const { rows } = await w.pool.query(
    `select (select count(*) from points_ledger where org_id = $1)::int as ledger,
            (select count(*) from tug_plays where org_id = $1)::int as plays,
            (select count(*) from tug_plays where org_id = $1 and status = 'running')::int as running`,
    [w.orgId],
  );
  return rows[0];
}

/** Waits until `n` backends of the test database wait on a lock. */
export async function waiting(pool: pg.Pool, n: number): Promise<void> {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const { rows } = await pool.query(
      `select count(*)::int as n from pg_stat_activity
       where datname = current_database() and wait_event_type = 'Lock' and pid <> pg_backend_pid()`,
    );
    if (rows[0].n >= n) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error("no lock wait");
}

/** A second connection in a transaction, to hold a lock; rolled back afterwards unless `fn` committed. */
export async function withHolder<T>(fn: (holder: pg.Client) => Promise<T>): Promise<T> {
  const holder = new pg.Client({ connectionString: inject("simapTestDbUrl") });
  await holder.connect();
  try {
    await holder.query("begin");
    return await fn(holder);
  } finally {
    await holder.query("rollback");
    await holder.end();
  }
}

export const holdMember = (holder: pg.Client, f: Fighter) =>
  holder.query("select 1 from members where id = $1 for no key update", [f.id]);

/** The machine key, spelled as the SIM-290 migration header spells it. */
export const holdMachine = (holder: pg.Client, w: World, x = 5, y = 5) =>
  holder.query(
    `select pg_advisory_xact_lock(hashtextextended('simap.tug_machine:' || $1::text || ':' || $2::text || ':'
       || $3::text || ':' || $4::text, 0))`,
    [w.orgId, w.room, String(x), String(y)],
  );
