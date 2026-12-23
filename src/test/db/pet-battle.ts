import { randomUUID } from "node:crypto";
import type pg from "pg";
import { workDateUtc7 } from "@/lib/presence/work-date";
import type { FighterBattle } from "@/lib/pet-battle/view";
import type { PetMove } from "@/lib/pet-battle/rules";
import type { OrgScope } from "@/server/http/org-scope";
import {
  acceptChallenge,
  openChallenge,
  type ChallengeResult,
} from "@/server/pet-battle/challenge";
import { chooseMove } from "@/server/pet-battle/play";
import {
  createGridCache,
  createMoveLimiter,
  createPositionStore,
  type Positions,
} from "@/server/realtime/positions";
import { addMember, addRoom, addSeat, newOrg } from "./fixtures";
import { enablePoints } from "./lottery";

// Pet battle DB fixtures (SIM-264). The arena sits at (5, 5) and is 3 x 2; a fighter stands at (5, 7), next to it.

const ARENA_AT = { x: 5, y: 5 };

export type World = {
  pool: pg.Pool;
  orgId: string;
  scope: OrgScope;
  room: string;
  deps: Positions;
  seq: number;
};

export type Fighter = {
  w: World;
  id: string;
  sub: string;
  seat: string;
  petId: string;
  caller: { sub: string; access: "member" | "super_admin"; tier: "user" | "manager" | "admin" };
};

export async function battleSettings(
  w: Pick<World, "pool" | "orgId">,
  o: { enabled?: boolean; maxStake?: number; dailyCap?: number } = {},
): Promise<void> {
  await w.pool.query(
    `insert into pet_battle_settings (org_id, enabled, max_stake, daily_stake_cap) values ($1, $2, $3, $4)
     on conflict (org_id) do update set enabled = excluded.enabled, max_stake = excluded.max_stake,
       daily_stake_cap = excluded.daily_stake_cap`,
    [w.orgId, o.enabled ?? true, o.maxStake ?? 20, o.dailyCap ?? 50],
  );
}

export async function placeArena(w: Pick<World, "pool" | "orgId">, roomId: string): Promise<void> {
  await w.pool.query("select map_items_seed($1)", [w.orgId]);
  await w.pool.query(
    `insert into layout_fixtures (org_id, room_id, kind, tile_x, tile_y, tile_rotation, sprite_key)
     values ($1, $2, null, $3, $4, 0, 'arena.pet')`,
    [w.orgId, roomId, ARENA_AT.x, ARENA_AT.y],
  );
}

/** A room with an arena in the same org. */
export async function addArena(w: World, code: string): Promise<string> {
  const room = await addRoom(w.pool, w.orgId, code);
  await placeArena(w, room);
  return room;
}

/** An org with cookies and battles on and one room with an arena. */
export async function battleWorld(pool: pg.Pool): Promise<World> {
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
  await battleSettings(w);
  w.room = await addArena(w, "A01");
  return w;
}

export async function grant(
  w: Pick<World, "pool" | "orgId">,
  memberId: string,
  amount: number,
): Promise<void> {
  await w.pool.query(
    `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor, earn_month)
     values ($1, $2, $3, 'grant', $4, 'because', 'system', '2000-01-01')`,
    [w.orgId, memberId, amount, randomUUID()],
  );
}

/** A live PRE-09 entry for the member's active presence, at a tile of `roomId`. */
export async function standAt(f: Fighter, x: number, y: number): Promise<void> {
  const { rows } = await f.w.pool.query(
    `select p.id, p.room_id, to_char(p.checked_in_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as at,
            r.layout_version
     from presence p join rooms r on r.org_id = p.org_id and r.id = p.room_id
     where p.org_id = $1 and p.member_id = $2 and p.checked_out_at is null`,
    [f.w.orgId, f.id],
  );
  const p = rows[0];
  f.w.deps.store.set(f.w.orgId, p.room_id, {
    memberId: f.id,
    x,
    y,
    sit: false,
    workDate: workDateUtc7(new Date()),
    layoutVersion: p.layout_version,
    gridKey: "k",
    presence: { id: p.id, roomId: p.room_id, seatId: f.seat, checkedInAt: p.at },
    updatedAt: Date.now(),
  });
}

/** A member with a pet, a balance (default 100), a check-in in the room and a tile next to the arena. */
export async function addFighter(
  w: World,
  o: { balance?: number; room?: string; checkedIn?: boolean; pet?: boolean } = {},
): Promise<Fighter> {
  const id = await addMember(w.pool, w.orgId);
  const sub: string = (await w.pool.query("select sub from members where id = $1", [id])).rows[0]
    .sub;
  const petId: string = (
    await w.pool.query(
      "select id from wardrobe_items where org_id = $1 and slot = 'pet' order by sort, id limit 1",
      [w.orgId],
    )
  ).rows[0].id;
  const room = o.room ?? w.room;
  const seq = ++w.seq;
  const seat = await addSeat(w.pool, w.orgId, room, "S", seq, {
    occupantId: id,
    code: `S-${seq}`,
  });
  const f: Fighter = { w, id, sub, seat, petId, caller: { sub, access: "member", tier: "user" } };
  if (o.pet !== false) await setPet(f, petId);
  const balance = o.balance ?? 100;
  if (balance > 0) await grant(w, id, balance);
  if (o.checkedIn !== false) {
    await checkIn(f);
    await standAt(f, ARENA_AT.x, ARENA_AT.y + 2);
  }
  return f;
}

/** Disables a room; a room with occupants cannot be disabled, so its seats are cleared first. */
export async function disableRoom(w: World, room: string): Promise<void> {
  await w.pool.query("update seats set occupant_id = null where org_id = $1 and room_id = $2", [
    w.orgId,
    room,
  ]);
  await w.pool.query(
    "update rooms set disabled_at = now(), disabled_by = 't' where org_id = $1 and id = $2",
    [w.orgId, room],
  );
}

export async function setPet(f: Fighter, petId: string | null): Promise<void> {
  const any = () => randomUUID();
  const look = {
    skin: any(),
    hair: any(),
    style: any(),
    shirt: any(),
    pants: any(),
    ...(petId ? { pet: petId } : {}),
  };
  await f.w.pool.query("update members set pixel_look_v2 = $2 where id = $1", [f.id, look]);
}

/** Checks the member in at their own seat, in that seat's room. */
export async function checkIn(f: Fighter): Promise<void> {
  await f.w.pool.query(
    `insert into presence (org_id, member_id, seat_id, room_id, work_date, checked_in_at, source)
     select $1, $2, s.id, s.room_id, $4::date, now(), 'self' from seats s where s.org_id = $1 and s.id = $3`,
    [f.w.orgId, f.id, f.seat, workDateUtc7(new Date())],
  );
}

/** Moves the seat and the open check-in to another room and stands the member next to its arena. */
export async function moveTo(f: Fighter, room: string): Promise<void> {
  await checkOut(f);
  await f.w.pool.query("update seats set room_id = $2 where id = $1", [f.seat, room]);
  await checkIn(f);
  await standAt(f, ARENA_AT.x, ARENA_AT.y + 2);
}

export async function checkOut(f: Fighter): Promise<void> {
  await f.w.pool.query("delete from presence where org_id = $1 and member_id = $2", [
    f.w.orgId,
    f.id,
  ]);
}

export const open = (
  f: Fighter,
  o: { stake?: number; room?: string; requestId?: string } = {},
): Promise<ChallengeResult> =>
  openChallenge(
    f.w.pool,
    f.w.scope,
    f.caller,
    { requestId: o.requestId ?? randomUUID(), roomId: o.room ?? f.w.room, stake: o.stake ?? 10 },
    f.w.deps,
  );

export const accept = (
  f: Fighter,
  id: string,
  requestId: string = randomUUID(),
): Promise<ChallengeResult> =>
  acceptChallenge(f.w.pool, f.w.scope, f.caller, id, requestId, f.w.deps);

export function battleOf(r: { ok: boolean; value?: { battle: FighterBattle } }): FighterBattle {
  if (!r.ok || !r.value) throw new Error(`refused: ${JSON.stringify(r)}`);
  return r.value.battle;
}

export async function opened(f: Fighter, o: Parameters<typeof open>[1] = {}): Promise<string> {
  return battleOf(await open(f, o)).id;
}

export async function running(
  a: Fighter,
  b: Fighter,
  o: Parameters<typeof open>[1] = {},
): Promise<string> {
  const id = await opened(a, o);
  battleOf(await accept(b, id));
  return id;
}

/** Makes the unresolved round open for choosing now. */
export async function openNow(w: World, id: string): Promise<void> {
  await w.pool.query(
    `update pet_battle_rounds set deadline_at = clock_timestamp() + interval '7900 milliseconds'
     where org_id = $1 and match_id = $2 and resolved_at is null`,
    [w.orgId, id],
  );
}

/** Puts the unresolved round's deadline `ms` in the past. */
export async function backdateRound(w: World, id: string, ms = 1000): Promise<void> {
  await w.pool.query(
    `update pet_battle_rounds set deadline_at = clock_timestamp() - $3::int * interval '1 millisecond'
     where org_id = $1 and match_id = $2 and resolved_at is null`,
    [w.orgId, id, ms],
  );
}

/** Puts an open challenge past its 2 minutes. */
export async function backdateOpen(w: World, id: string): Promise<void> {
  await w.pool.query(
    "update pet_battles set opened_at = opened_at - interval '3 minutes' where org_id = $1 and id = $2",
    [w.orgId, id],
  );
}

export const move = (f: Fighter, id: string, round: number, m: PetMove) =>
  chooseMove(f.w.pool, f.w.scope, f.caller, id, { round, move: m });

/** One round in which both choose. */
export async function playRound(
  a: Fighter,
  b: Fighter,
  id: string,
  round: number,
  am: PetMove,
  bm: PetMove,
) {
  await openNow(a.w, id);
  await move(a, id, round, am);
  return move(b, id, round, bm);
}

export async function matchRow(w: World, id: string) {
  return (
    await w.pool.query(
      `select status, outcome, winner_id, stake, opponent_id, challenger_pet_id, opponent_pet_id, ended_at
       from pet_battles where org_id = $1 and id = $2`,
      [w.orgId, id],
    )
  ).rows[0];
}

/** The ledger rows of one match, stakes first: `[member, source, amount]`. */
export async function ledgerOf(w: World, id: string): Promise<[string, string, number][]> {
  const { rows } = await w.pool.query(
    `select member_id, source, amount from points_ledger where org_id = $1 and ref = $2
     order by source = 'battle_stake' desc, source, member_id`,
    [w.orgId, id],
  );
  return rows.map((r) => [r.member_id, r.source, r.amount]);
}

export const ledgerSum = async (w: World, id: string): Promise<number> =>
  (await ledgerOf(w, id)).reduce((s, r) => s + r[2], 0);

export const balanceOf = async (f: Fighter): Promise<number> =>
  (
    await f.w.pool.query(
      "select coalesce(sum(amount), 0)::int as s from points_ledger where org_id = $1 and member_id = $2",
      [f.w.orgId, f.id],
    )
  ).rows[0].s;

export async function counts(w: World) {
  const { rows } = await w.pool.query(
    `select (select count(*) from points_ledger where org_id = $1)::int as ledger,
            (select count(*) from pet_battles where org_id = $1)::int as matches,
            (select count(*) from pet_battle_rounds where org_id = $1)::int as rounds,
            (select count(*) from pet_battle_fighters where org_id = $1)::int as fighters`,
    [w.orgId],
  );
  return rows[0];
}
