import "server-only";
import { toMyResult, toResult, toUnsettledDraw } from "@/lib/lottery/dto";
import { drawJackpot } from "@/lib/lottery/jackpot";
import {
  LOTTERY_MAX_TICKETS_PER_MEMBER,
  LOTTERY_RESULTS_LIMIT,
  ticketCapFor,
  type LotteryStateDto,
  type MatchRule,
  type TicketResult,
  type MyResultDto,
  type ResultDto,
  type UnsettledDrawDto,
} from "@/lib/lottery/types";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { myMemberId } from "@/server/notifications/read";
import { findKiosk } from "./kiosk";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

const pad = (n: number) => String(n).padStart(3, "0");

/**
 * GET /api/lottery: the public values, the unsettled draws, the last 10 results and the caller's own tickets. The
 * unsettled-draw query lists its columns: it never selects `number` or `salt` (GAM-07). Org-scoped (R6).
 */
export async function readLotteryState(
  db: Db,
  scope: OrgScope,
  sub: string,
  access: "member" | "super_admin",
  o: { settling: boolean },
): Promise<LotteryStateDto> {
  const now = (
    await orgQuery<{ t: Date }>(
      db,
      scope,
      "select clock_timestamp() as t from (select $1::uuid as org_id) o where o.org_id = $1::uuid",
    )
  ).rows[0]!.t;
  const settings = (
    await orgQuery<{
      enabled: boolean | null;
      draw_interval_hours: number | null;
      interval_minutes: number | null;
      ticket_price: number | null;
      show_winner_names: boolean | null;
      two_digit_prize: number | null;
      points_on: boolean | null;
    }>(
      db,
      scope,
      `select ls.enabled, ls.draw_interval_hours,
              coalesce(ls.draw_interval_minutes, ls.draw_interval_hours * 60)::int as interval_minutes, ls.ticket_price, ls.show_winner_names, ls.two_digit_prize, ps.enabled as points_on
       from (select $1::uuid as org_id) o
       left join lottery_settings ls on ls.org_id = o.org_id
       left join points_settings ps on ps.org_id = o.org_id
       where o.org_id = $1::uuid`,
    )
  ).rows[0]!;
  const showNames = settings.show_winner_names ?? true;
  const kiosk = await findKiosk(db, scope);
  const memberId = await myMemberId(db, scope, sub, access);

  const unsettled = (
    await orgQuery<{
      id: string;
      draw_no: number;
      opened_at: Date;
      sales_close_at: Date;
      draw_at: Date;
      ticket_price: number;
      carry_in: number;
      seed_added: number;
      commitment: string;
      revenue: number;
      match_rule: MatchRule;
      two_digit_prize: number;
    }>(
      db,
      scope,
      `select d.id, d.draw_no, d.opened_at, d.sales_close_at, d.draw_at, d.ticket_price, d.carry_in, d.seed_added,
         d.match_rule, d.two_digit_prize,
         encode(d.commitment, 'hex') as commitment,
         (select coalesce(sum(k.price_paid), 0)::int from lottery_tickets k
           where k.org_id = d.org_id and k.draw_id = d.id and k.status = 'active') as revenue
       from lottery_draws d
       where d.org_id = $1 and d.status = 'open'
       order by d.draw_no`,
    )
  ).rows;
  const mine = new Map<string, string[]>();
  if (memberId && unsettled.length > 0) {
    const { rows } = await orgQuery<{ draw_id: string; number: number }>(
      db,
      scope,
      `select draw_id, number from lottery_tickets
       where org_id = $1 and member_id = $2 and draw_id = any($3::uuid[]) order by number`,
      [memberId, unsettled.map((d) => d.id)],
    );
    for (const r of rows) mine.set(r.draw_id, [...(mine.get(r.draw_id) ?? []), pad(r.number)]);
  }
  const dtos: UnsettledDrawDto[] = unsettled.map((d, i) =>
    toUnsettledDraw(
      {
        id: d.id,
        drawNo: d.draw_no,
        openedAt: d.opened_at.toISOString(),
        salesCloseAt: d.sales_close_at.toISOString(),
        drawAt: d.draw_at.toISOString(),
        ticketPrice: d.ticket_price,
        jackpot: drawJackpot({ carryIn: d.carry_in, seedAdded: d.seed_added, revenue: d.revenue }),
        commitment: d.commitment,
        matchRule: d.match_rule,
        twoDigitPrize: d.two_digit_prize,
      },
      {
        myTickets: mine.get(d.id) ?? [],
        jackpotPending: i > 0,
        superAdmin: access === "super_admin",
        cap: ticketCapFor(d.match_rule),
      },
    ),
  );
  const selling = dtos.find((d) => new Date(d.salesCloseAt).getTime() > now.getTime()) ?? null;
  const closing = dtos.find((d) => d !== selling) ?? null;

  const settled = (
    await orgQuery<{
      id: string;
      draw_no: number;
      draw_at: Date;
      settled_at: Date;
      number: string;
      salt: string;
      commitment: string;
      jackpot: number;
      winning_ticket_count: number;
      prize_per_ticket: number;
      remainder_out: number;
      match_rule: MatchRule;
      two_digit_prize: number;
      two_digit_ticket_count: number;
    }>(
      db,
      scope,
      `select d.id, d.draw_no, d.draw_at, d.settled_at, lpad(d.number::text, 3, '0') as number,
         encode(d.salt, 'hex') as salt, encode(d.commitment, 'hex') as commitment, d.jackpot,
         d.winning_ticket_count, d.prize_per_ticket, d.remainder_out, d.match_rule, d.two_digit_prize,
         coalesce(d.two_digit_ticket_count, 0) as two_digit_ticket_count
       from lottery_draws d
       where d.org_id = $1 and d.status = 'settled'
       order by d.draw_no desc limit ${LOTTERY_RESULTS_LIMIT}`,
    )
  ).rows;
  const winners = new Map<string, string[]>();
  if (showNames && settled.length > 0) {
    const { rows } = await orgQuery<{ draw_id: string; display_name: string }>(
      db,
      scope,
      `select k.draw_id, m.display_name
       from lottery_tickets k
       join members m on m.org_id = k.org_id and m.id = k.member_id
       where k.org_id = $1 and k.draw_id = any($2::uuid[]) and k.status = 'won'
       order by m.display_name, k.member_id`,
      [settled.map((d) => d.id)],
    );
    for (const r of rows) {
      winners.set(r.draw_id, [...(winners.get(r.draw_id) ?? []), r.display_name]);
    }
  }
  const results: ResultDto[] = settled.map((d) =>
    toResult(
      {
        id: d.id,
        drawNo: d.draw_no,
        drawAt: d.draw_at.toISOString(),
        settledAt: d.settled_at.toISOString(),
        number: d.number,
        salt: d.salt,
        commitment: d.commitment,
        jackpot: d.jackpot,
        winningTicketCount: d.winning_ticket_count,
        prizePerTicket: d.prize_per_ticket,
        remainder: d.remainder_out,
        matchRule: d.match_rule,
        twoDigitPrize: d.two_digit_prize,
        twoDigitTicketCount: d.two_digit_ticket_count,
      },
      showNames ? (winners.get(d.id) ?? []) : null,
    ),
  );

  let myResults: MyResultDto[] = [];
  if (memberId) {
    const { rows } = await orgQuery<{
      id: string;
      draw_no: number;
      draw_at: Date;
      number: string;
      prize: number;
      tickets: number[];
      won: boolean[];
      results: TicketResult[];
      matched: (number | null)[];
      match_rule: MatchRule;
      two_digit_prize: number;
      share: number;
      two: number;
    }>(
      db,
      scope,
      `select d.id, d.draw_no, d.draw_at, lpad(d.number::text, 3, '0') as number,
         d.match_rule, d.two_digit_prize,
         (count(*) filter (where k.status = 'won'))::int * d.prize_per_ticket as share,
         (count(*) filter (where k.status = 'won_2'))::int as two,
         ((count(*) filter (where k.status = 'won'))::bigint * d.prize_per_ticket
           + (count(*) filter (where k.status = 'won_2'))::bigint * d.two_digit_prize)::int as prize,
         array_agg(k.number order by k.number) as tickets,
         array_agg(k.status = 'won' order by k.number) as won,
         array_agg(k.status order by k.number) as results,
         array_agg(k.digits_matched order by k.number) as matched
       from lottery_draws d
       join lottery_tickets k on k.org_id = d.org_id and k.draw_id = d.id
       where d.org_id = $1 and d.status = 'settled' and k.member_id = $2
       group by d.org_id, d.id
       order by d.draw_no desc limit ${LOTTERY_RESULTS_LIMIT}`,
      [memberId],
    );
    myResults = rows.map((r) =>
      toMyResult(
        {
          id: r.id,
          drawNo: r.draw_no,
          drawAt: r.draw_at.toISOString(),
          number: r.number,
          matchRule: r.match_rule,
          twoDigitPrize: r.two_digit_prize,
        },
        r.tickets.map((n, i) => ({
          number: pad(n),
          won: r.won[i] === true,
          result: r.results[i]!,
          digitsMatched: r.matched[i] ?? null,
        })),
        r.prize,
        { jackpotShare: r.share, twoDigitCount: r.two },
      ),
    );
  }

  return {
    serverNow: now.toISOString(),
    orgId: scope.orgId.toLowerCase(),
    enabled: settings.enabled === true,
    pointsOn: settings.points_on === true,
    settings: {
      intervalHours: settings.draw_interval_hours ?? 4,
      intervalMinutes: settings.interval_minutes ?? 240,
      ticketPrice: settings.ticket_price ?? 10,
      showWinnerNames: showNames,
      twoDigitPrize: settings.two_digit_prize ?? 100,
    },
    maxTicketsPerMember: LOTTERY_MAX_TICKETS_PER_MEMBER,
    kiosk:
      kiosk && !kiosk.roomDisabled
        ? {
            roomId: kiosk.roomId,
            roomCode: kiosk.roomCode,
            roomName: kiosk.roomName,
            tileX: kiosk.tileX,
            tileY: kiosk.tileY,
            w: kiosk.w,
            h: kiosk.h,
          }
        : null,
    kioskClosed: kiosk?.roomDisabled === true,
    selling,
    closing,
    results,
    myResults,
    settling: o.settling,
  };
}
