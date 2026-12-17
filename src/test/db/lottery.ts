import { createHash, randomBytes, randomUUID } from "node:crypto";
import type pg from "pg";
import { commitmentInput } from "@/lib/lottery/commit";

// SiLoteri DB fixtures (SIM-215, reused by SIM-216/217). Times are relative to the DB clock, so the real clock decides
// "due". Nothing here prints the drawn number or the salt.

type Q = Pick<pg.Pool, "query">;

export async function enablePoints(db: Q, orgId: string, on: boolean): Promise<void> {
  await db.query(
    `insert into points_settings (org_id, enabled) values ($1, $2)
     on conflict (org_id) do update set enabled = excluded.enabled`,
    [orgId, on],
  );
}

export type LotterySettingsOpts = {
  enabled?: boolean;
  intervalHours?: number;
  ticketPrice?: number;
  startingJackpot?: number;
  showWinnerNames?: boolean;
  carried?: number;
  /** SIM-236: sent only when set, so the column default (100) applies otherwise. */
  twoDigitPrize?: number;
  /** SIM-244: sent only when set; otherwise the column stays NULL (a legacy hours-only row). */
  intervalMinutes?: number;
  /** SIM-244: sent only when set; otherwise the column stays NULL (no anchor yet). */
  anchorAt?: Date;
};

export async function lotterySettings(
  db: Q,
  orgId: string,
  o: LotterySettingsOpts = {},
): Promise<void> {
  const extra: [string, unknown][] = [];
  if (o.twoDigitPrize !== undefined) extra.push(["two_digit_prize", o.twoDigitPrize]);
  if (o.intervalMinutes !== undefined) extra.push(["draw_interval_minutes", o.intervalMinutes]);
  if (o.anchorAt !== undefined) extra.push(["schedule_anchor_at", o.anchorAt]);
  await db.query(
    `insert into lottery_settings (org_id, enabled, draw_interval_hours, ticket_price, starting_jackpot,
       show_winner_names, carried_jackpot${extra.map(([c]) => `, ${c}`).join("")})
     values ($1, $2, $3, $4, $5, $6, $7${extra.map((_, i) => `, $${i + 8}`).join("")})
     on conflict (org_id) do update set enabled = excluded.enabled,
       draw_interval_hours = excluded.draw_interval_hours, ticket_price = excluded.ticket_price,
       starting_jackpot = excluded.starting_jackpot, show_winner_names = excluded.show_winner_names,
       carried_jackpot = excluded.carried_jackpot${extra.map(([c]) => `, ${c} = excluded.${c}`).join("")}`,
    [
      orgId,
      o.enabled ?? true,
      o.intervalHours ?? 4,
      o.ticketPrice ?? 10,
      o.startingJackpot ?? 1000,
      o.showWinnerNames ?? true,
      o.carried ?? 0,
      ...extra.map(([, v]) => v),
    ],
  );
}

export type InsertDrawOpts = {
  drawNo?: number;
  /** Draw time as milliseconds from the DB clock (negative = already due). */
  drawInMs?: number;
  /** Defaults to the draw time minus 1 minute (the window for intervals of 10 minutes or more). */
  salesCloseInMs?: number;
  carryIn?: number;
  seedAdded?: number;
  number?: number;
  ticketPrice?: number;
  /** SIM-235: sent only when set, so the column default (exact) applies otherwise. */
  matchRule?: "exact" | "any_order";
  /** SIM-236: sent only when set (default 0). */
  twoDigitPrize?: number;
};

export type InsertedDraw = { id: string; drawNo: number; number: number; saltHex: string };

export async function insertDraw(
  db: Q,
  orgId: string,
  o: InsertDrawOpts = {},
): Promise<InsertedDraw> {
  const drawNo = o.drawNo ?? 1;
  const number = o.number ?? 7;
  const drawInMs = o.drawInMs ?? 3_600_000;
  const salesCloseInMs = o.salesCloseInMs ?? drawInMs - 60_000;
  const salt = randomBytes(32);
  const saltHex = salt.toString("hex");
  const commitment = createHash("sha256")
    .update(commitmentInput({ orgId, drawNo, number, saltHex }))
    .digest();
  const { rows } = await db.query(
    `insert into lottery_draws (org_id, draw_no, opened_at, sales_close_at, draw_at, ticket_price, seed_added,
       carry_in, commitment, number, salt${o.matchRule ? ", match_rule" : ""}${o.twoDigitPrize !== undefined ? ", two_digit_prize" : ""})
     values ($1, $2, clock_timestamp() + ($3::int - 7200000) * interval '1 millisecond',
       clock_timestamp() + $4::int * interval '1 millisecond',
       clock_timestamp() + $3::int * interval '1 millisecond', $5, $6, $7, $8, $9, $10${o.matchRule ? ", $11" : ""}${o.twoDigitPrize !== undefined ? `, $${o.matchRule ? 12 : 11}` : ""})
     returning id`,
    [
      orgId,
      drawNo,
      drawInMs,
      salesCloseInMs,
      o.ticketPrice ?? 10,
      o.seedAdded ?? 0,
      o.carryIn ?? 0,
      commitment,
      number,
      salt,
      ...(o.matchRule ? [o.matchRule] : []),
      ...(o.twoDigitPrize !== undefined ? [o.twoDigitPrize] : []),
    ],
  );
  return { id: rows[0].id, drawNo, number, saltHex };
}

/** The `lottery_ticket` ledger row (ref = ticket id) first, then the ticket. Returns the ticket id. */
export async function buyTicket(
  db: Q,
  orgId: string,
  memberId: string,
  drawId: string,
  number: number,
  price = 10,
  digitSet: string | null = null,
): Promise<string> {
  const id = randomUUID();
  const l = await db.query(
    `insert into points_ledger (org_id, member_id, amount, source, ref, actor, earn_month)
     values ($1, $2, $3, 'lottery_ticket', $4, 'system', '2000-01-01') returning id`,
    [orgId, memberId, -price, id],
  );
  await db.query(
    `insert into lottery_tickets (id, org_id, draw_id, member_id, number, price_paid, request_id, ledger_id, digit_set)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [id, orgId, drawId, memberId, number, price, randomUUID(), l.rows[0].id, digitSet],
  );
  return id;
}

/** Places the org's SiLoteri kiosk in a room (`map_items_seed` first, as the jukebox tests do). */
export async function placeKiosk(
  db: Q,
  orgId: string,
  roomId: string,
  x = 1,
  y = 1,
): Promise<void> {
  await db.query("select map_items_seed($1)", [orgId]);
  await db.query(
    `insert into layout_fixtures (org_id, room_id, kind, tile_x, tile_y, tile_rotation, sprite_key)
     values ($1, $2, null, $3, $4, 0, 'kiosk.lottery')`,
    [orgId, roomId, x, y],
  );
}
