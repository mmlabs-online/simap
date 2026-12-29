import { randomUUID } from "node:crypto";
import type pg from "pg";
import { newDeck, type Card } from "@/lib/xidach/rules";
import {
  createGridCache,
  createMoveLimiter,
  createPositionStore,
} from "@/server/realtime/positions";
import { dealRound, drawRound, standRound } from "@/server/xidach/actions";
import { cancelRound, openRound, placeBet, type XidachResult } from "@/server/xidach/rounds";
import type { OpenRoundInput } from "@/lib/validate/xidach";
import { addRoom, newOrg } from "./fixtures";
import { enablePoints } from "./lottery";
import { addFighter, type Fighter, type World } from "./pet-battle";

// Xì dách DB fixtures (SIM-283), on the pet battle member fixtures. The table sits at (5, 5) and is 3 x 2; a player
// stands at (5, 7), next to it. `available` is passed true here, so these fixtures do not depend on `XIDACH_AVAILABLE`.
// The 7 x 5 set at the same corner covers x 5..11, y 5..9, so it is in reach from x 3..13, y 3..11.

export async function placeTable(w: Pick<World, "pool" | "orgId">, roomId: string): Promise<void> {
  await w.pool.query("select map_items_seed($1)", [w.orgId]);
  await w.pool.query(
    `insert into layout_fixtures (org_id, room_id, kind, tile_x, tile_y, tile_rotation, sprite_key)
     values ($1, $2, null, 5, 5, 0, 'table.xidach')`,
    [w.orgId, roomId],
  );
}

/** Swaps the room's table for the 7 x 5 set (SIM-302), with its top left tile at (x, y). */
export async function enlargeTable(w: World, x = 5, y = 5, room = w.room): Promise<void> {
  await w.pool.query(
    `update layout_fixtures set sprite_key = 'table.xidach.large', tile_x = $3, tile_y = $4
     where org_id = $1 and room_id = $2`,
    [w.orgId, room, x, y],
  );
}

export async function addTable(w: World, code: string): Promise<string> {
  const room = await addRoom(w.pool, w.orgId, code);
  await placeTable(w, room);
  return room;
}

/** The stored switch, written directly, without the audit row of the service. */
export async function xidachSwitch(
  w: Pick<World, "pool" | "orgId">,
  enabled: boolean,
): Promise<void> {
  await w.pool.query(
    `insert into xidach_settings (org_id, enabled) values ($1, $2)
     on conflict (org_id) do update set enabled = excluded.enabled`,
    [w.orgId, enabled],
  );
}

/** An org with cookies and xì dách on and one room with a table. */
export async function xidachWorld(pool: pg.Pool): Promise<World> {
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
  await xidachSwitch(w, true);
  w.room = await addTable(w, "X01");
  return w;
}

export const addPlayer = (w: World, o: { balance?: number; room?: string } = {}) =>
  addFighter(w, { ...o, pet: false });

export const TERMS = { minBet: 1, maxBet: 50, bank: 100 };

export const open = (f: Fighter, o: Partial<OpenRoundInput> = {}): Promise<XidachResult> =>
  openRound(
    f.w.pool,
    f.w.scope,
    f.caller,
    { requestId: randomUUID(), roomId: f.w.room, ...TERMS, ...o },
    f.w.deps,
    true,
  );

export const bet = (
  f: Fighter,
  id: string,
  amount = 10,
  requestId: string = randomUUID(),
): Promise<XidachResult> =>
  placeBet(f.w.pool, f.w.scope, f.caller, id, { requestId, bet: amount }, f.w.deps, true);

export const cancel = (f: Fighter, id: string): Promise<XidachResult> =>
  cancelRound(f.w.pool, f.w.scope, f.caller, id);

export const deal = (f: Fighter, id: string): Promise<XidachResult> =>
  dealRound(f.w.pool, f.w.scope, f.caller, id);

export const draw = (f: Fighter, id: string, cardCount = 2): Promise<XidachResult> =>
  drawRound(f.w.pool, f.w.scope, f.caller, id, { cardCount });

export const stand = (f: Fighter, id: string): Promise<XidachResult> =>
  standRound(f.w.pool, f.w.scope, f.caller, id);

/** A deck that starts with the given cards; the rest of `newDeck()` follows. */
export function stackDeck(first: Card[]): Card[] {
  return [...first, ...newDeck().filter((card) => !first.includes(card))];
}

/** A deck that deals these two-card hands (in seat order) and the banker's, then `next`. */
export function dealDeck(hands: Card[][], banker: Card[], next: Card[] = []): Card[] {
  return stackDeck([
    ...hands.map((h) => h[0]!),
    banker[0]!,
    ...hands.map((h) => h[1]!),
    banker[1]!,
    ...next,
  ]);
}

/** Moves every stored time of a live round that many seconds into the past; an ended round never changes. */
export async function age(w: World, id: string, seconds: number): Promise<void> {
  await w.pool.query(
    `update xidach_rounds set opened_at = opened_at - $3::int * interval '1 second',
       dealt_at = dealt_at - $3::int * interval '1 second',
       deadline_at = deadline_at - $3::int * interval '1 second'
     where org_id = $1 and id = $2 and status in ('betting', 'players', 'banker')`,
    [w.orgId, id, seconds],
  );
}

export function roundOf(r: XidachResult) {
  if (!r.ok) throw new Error(`refused: ${JSON.stringify(r)}`);
  return r.value.round;
}

export const opened = async (f: Fighter, o: Partial<OpenRoundInput> = {}): Promise<string> =>
  roundOf(await open(f, o)).id;

export const code = (r: XidachResult) => (r.ok ? r.status : r.code);

export async function roundRow(w: World, id: string) {
  return (
    await w.pool.query(
      `select status, bet_total, ended_at, deadline_at, opened_at from xidach_rounds where org_id = $1 and id = $2`,
      [w.orgId, id],
    )
  ).rows[0];
}

/** Puts the betting deadline a second in the past. */
export async function lapse(w: World, id: string): Promise<void> {
  await w.pool.query(
    `update xidach_rounds set opened_at = opened_at - interval '61 seconds',
       deadline_at = clock_timestamp() - interval '1 second' where org_id = $1 and id = $2`,
    [w.orgId, id],
  );
}

/** The ledger of the whole org's xì dách rows: `[member, source, amount, ref]`. */
export async function xidachLedger(w: World): Promise<[string, string, number, string][]> {
  const { rows } = await w.pool.query(
    `select member_id, source, amount, ref from points_ledger
     where org_id = $1 and source like 'xidach%' order by created_at, source`,
    [w.orgId],
  );
  return rows.map((r) => [r.member_id, r.source, r.amount, r.ref]);
}

export async function xidachCounts(w: World) {
  const { rows } = await w.pool.query(
    `select (select count(*) from points_ledger where org_id = $1)::int as ledger,
            (select count(*) from xidach_rounds where org_id = $1)::int as rounds,
            (select count(*) from xidach_hands where org_id = $1)::int as hands,
            (select count(*) from xidach_participants where org_id = $1)::int as participants`,
    [w.orgId],
  );
  return rows[0];
}

/** Takes `amount` cookies away, as a spend would. */
export async function spend(f: Fighter, amount: number): Promise<void> {
  await f.w.pool.query(
    `insert into points_ledger (org_id, member_id, amount, source, ref, actor)
     values ($1, $2, $3, 'gift_sent', $4, 'system')`,
    [f.w.orgId, f.id, -amount, randomUUID()],
  );
}

/** A cancelled round without a bet, opened that many seconds ago. */
export async function addEmptyRound(f: Fighter, secondsAgo: number): Promise<void> {
  await f.w.pool.query(
    `insert into xidach_rounds (org_id, room_id, banker_id, min_bet, max_bet, bank, status, request_id, opened_at,
       ended_at)
     select $1, gen_random_uuid(), $2, 1, 1, 2, 'cancelled', gen_random_uuid(), t.at, t.at
     from (select clock_timestamp() - $3::int * interval '1 second' as at) t`,
    [f.w.orgId, f.id, secondsAgo],
  );
}

/** A finished round with one bet and a tie; no ledger rows. */
export async function addFinishedRound(
  banker: Fighter,
  player: Fighter,
  room: string,
  endedAgoMs: number,
): Promise<string> {
  const { pool, orgId } = banker.w;
  const deck = newDeck();
  const id = randomUUID();
  await pool.query(
    `insert into xidach_rounds (id, org_id, room_id, banker_id, min_bet, max_bet, bank, request_id, deadline_at)
     values ($1, $2, $3, $4, 1, 50, 100, gen_random_uuid(), now())`,
    [id, orgId, room, banker.id],
  );
  await pool.query(
    `insert into xidach_hands (org_id, round_id, member_id, seat, bet, request_id)
     values ($1, $2, $3, 1, 10, gen_random_uuid())`,
    [orgId, id, player.id],
  );
  await pool.query(
    `update xidach_rounds set status = 'players', deck = $2::text[], dealt_at = now(), banker_cards = $3::text[]
     where id = $1`,
    [id, deck, [deck[1], deck[3]]],
  );
  await pool.query(
    `update xidach_hands set cards = $2::text[], ended = true, result = 'tie', amount = 0 where round_id = $1`,
    [id, [deck[0], deck[2]]],
  );
  await pool.query(
    `update xidach_rounds set status = 'finished', deadline_at = null,
       ended_at = clock_timestamp() - $2::int * interval '1 millisecond' where id = $1`,
    [id, endedAgoMs],
  );
  return id;
}
