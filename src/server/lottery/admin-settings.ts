import "server-only";
import { drawJackpot } from "@/lib/lottery/jackpot";
import { anchorOnSave } from "@/lib/lottery/schedule";
import {
  effectiveIntervalMinutes,
  legacyHoursFor,
  LOTTERY_SETTINGS_COLUMNS,
  lotterySettingsFromRow,
  type LotteryAdminView,
  type LotterySettings,
} from "@/lib/lottery/settings";
import { writeAudit } from "@/server/audit/write";
import { withTx, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { readPointsSettings } from "@/server/points/settings";
import { ISO } from "@/server/requests/requests";
import { dbNow, sellingDrawAt } from "./anchor";
import { findKiosk } from "./kiosk";
import { lockLottery } from "./settle";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

const KEYS = Object.keys(LOTTERY_SETTINGS_COLUMNS) as (keyof LotterySettings)[];
const COLS = KEYS.map((k) => LOTTERY_SETTINGS_COLUMNS[k]).join(", ");

/**
 * GAM-01 Admin view: the settings, whether cookies are on, the earliest unsettled draw (a ticket count only) and the
 * kiosk. Explicit columns only: never the drawn number or the salt (GAM-07).
 */
export async function readLotteryAdmin(db: Db, scope: OrgScope): Promise<LotteryAdminView> {
  const settings = lotterySettingsFromRow(
    (await orgQuery(db, scope, `select ${COLS} from lottery_settings where org_id = $1`)).rows[0],
  );
  const pointsOn = (await readPointsSettings(db, scope)).enabled;
  const d = (
    await orgQuery(
      db,
      scope,
      `select d.draw_no, to_char(d.draw_at at time zone 'UTC', ${ISO}) as draw_at, d.carry_in, d.seed_added,
              (select coalesce(sum(t.price_paid), 0)::int from lottery_tickets t
                where t.org_id = d.org_id and t.draw_id = d.id and t.status = 'active') as revenue,
              (select count(*)::int from lottery_tickets t
                where t.org_id = d.org_id and t.draw_id = d.id and t.status = 'active') as sold
       from lottery_draws d
       where d.org_id = $1 and d.status = 'open'
       order by d.draw_no limit 1`,
    )
  ).rows[0];
  const kiosk = await findKiosk(db, scope);
  return {
    settings,
    pointsOn,
    draw: d
      ? {
          drawNo: d.draw_no,
          drawAt: d.draw_at,
          jackpot: drawJackpot({
            carryIn: d.carry_in,
            seedAdded: d.seed_added,
            revenue: d.revenue,
          }),
          ticketsSold: d.sold,
        }
      : null,
    kiosk: kiosk
      ? { roomCode: kiosk.roomCode, roomName: kiosk.roomName, roomDisabled: kiosk.roomDisabled }
      : null,
  };
}

/**
 * Saves the six settings and writes one audit row with each changed field's old and new value (SYS-03, OQ-279), in
 * one transaction. `intervalMinutes` is the draw interval (the route passes hours × 60 until SIM-245); it is written
 * to `draw_interval_minutes`, and to the old hours column only when it is an old allowed value (GAM-02 *Migration*).
 * Turning SiLoteri on, or changing the interval while it is on, also sets the schedule anchor (GAM-02 *Schedule*).
 * Takes the lottery lock first (the engine's order) and never writes `carried_jackpot`. Turning
 * SiLoteri on while cookies are off is refused before any write. No change = no update and no audit row. The caller
 * settles after the commit.
 */
export async function saveLotterySettings(
  pool: TxPool,
  scope: OrgScope,
  actorSub: string,
  put: LotterySettings,
  intervalMinutes: number,
): Promise<{ ok: true } | { ok: false; code: "points_off" }> {
  return withTx(pool, async (c) => {
    await lockLottery(c, scope, "wait");
    const pointsOn = (await readPointsSettings(c, scope)).enabled;
    const old = lotterySettingsFromRow(
      (
        await orgQuery(
          c,
          scope,
          `select ${COLS} from lottery_settings where org_id = $1 for update`,
        )
      ).rows[0],
    );
    if (put.enabled && !old.enabled && !pointsOn)
      return { ok: false as const, code: "points_off" as const };
    const oldMinutes = (
      await orgQuery<{ minutes: number | null }>(
        c,
        scope,
        "select coalesce(draw_interval_minutes, draw_interval_hours * 60)::int as minutes from lottery_settings where org_id = $1",
      )
    ).rows[0]?.minutes;
    const changed: Record<string, { old: unknown; new: unknown }> = {};
    for (const k of KEYS) if (old[k] !== put[k]) changed[k] = { old: old[k], new: put[k] };
    const before = oldMinutes ?? effectiveIntervalMinutes(null, old.intervalHours);
    const intervalChanged = before !== intervalMinutes;
    if (intervalChanged) changed.intervalMinutes = { old: before, new: intervalMinutes };
    if (Object.keys(changed).length === 0) return { ok: true as const };
    const enabling = put.enabled && !old.enabled;
    let anchor: Date | null = null;
    if (enabling || (put.enabled && intervalChanged)) {
      const t = await dbNow(c, scope);
      anchor = anchorOnSave({
        enabling,
        intervalChanged,
        enabledAfter: put.enabled,
        sellingDrawAt: await sellingDrawAt(c, scope, t),
        now: t,
      });
    }
    await orgQuery(
      c,
      scope,
      `insert into lottery_settings (org_id, enabled, draw_interval_hours, ticket_price, starting_jackpot,
         show_winner_names, two_digit_prize, updated_by, updated_at, draw_interval_minutes, schedule_anchor_at)
       select o.org_id, $2, coalesce($3::int, 4), $4, $5, $6, $7, $8::uuid, now(), $9::int, $10::timestamptz
       from (select $1::uuid as org_id) o where o.org_id = $1::uuid
       on conflict (org_id) do update set enabled = excluded.enabled,
         draw_interval_hours = coalesce($3::int, lottery_settings.draw_interval_hours),
         draw_interval_minutes = excluded.draw_interval_minutes,
         schedule_anchor_at = coalesce($10::timestamptz, lottery_settings.schedule_anchor_at),
         ticket_price = excluded.ticket_price,
         starting_jackpot = excluded.starting_jackpot, show_winner_names = excluded.show_winner_names,
         two_digit_prize = excluded.two_digit_prize,
         updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      [
        put.enabled,
        legacyHoursFor(intervalMinutes),
        put.ticketPrice,
        put.startingJackpot,
        put.showWinnerNames,
        put.twoDigitPrize,
        actorSub,
        intervalMinutes,
        anchor,
      ],
    );
    await writeAudit(c, scope, {
      actorSub,
      action: "lottery.settings_update",
      entity: "lottery_settings",
      entityId: null,
      meta: { changed },
    });
    return { ok: true as const };
  });
}
