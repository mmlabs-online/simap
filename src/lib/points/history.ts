import { formatNumber } from "@/lib/lottery/commit";
import { workDateUtc7 } from "@/lib/presence/work-date";
import type { PointsSettings } from "@/lib/points/settings";
import { opponentByNo } from "@/lib/tug/play";
import type { TugOpponentId } from "@/lib/tug/rules";
import { isWorkDateSource, type PointsSource } from "@/lib/points/sources";

export const POINTS_PAGE_DEFAULT = 20;
export const POINTS_PAGE_MAX = 50;

/** `actor` null = the system; `displayName` null = a person with no member row in the org (e.g. the D86 super-admin). Never a raw sub. */
export type PointsHistoryItem = {
  id: string;
  amount: number;
  source: PointsSource;
  reason: string | null;
  /** UTC+7 date; for `checkin` and `checkin_early` the work date only (PTS-04, PTS-10). */
  date: string;
  /** Null for `checkin` and `checkin_early`: the API never returns the check-in time with points data (PTS-04). */
  createdAt: string | null;
  actor: null | { displayName: string | null };
  reverses: string | null;
  reversed: boolean;
  earnMonth: string;
  /** SiLoteri draw and ticket number (PTS-05); only in the caller's own history, `number` null for a prize. */
  lottery?: {
    drawNo: number;
    number: string | null;
    /** `lottery_prize` rows only: the member's jackpot cookies in the draw (D219). */
    jackpotShare?: number | null;
    /** `lottery_prize` rows only: the member's 2-digit tickets in the draw (D219). */
    twoDigitCount?: number | null;
  } | null;
  /** PTS-16: the other member of a `gift_sent` (the recipient) or `gift_received` (the giver) row; absent on other rows. */
  gift?: { member: { id: string; displayName: string | null } };
  /** GAM-12: the other fighter of a `battle_stake`, `battle_payout` or `battle_refund` row; absent on other rows. */
  battle?: { opponent: { id: string; displayName: string | null } };
  /** GAM-17: only on `xidach_hold` and `xidach_return` rows whose round the row's member was in. */
  xidach?: XidachHistory;
  /** GAM-22: the machine's opponent, only on `tug_play` and `tug_reward` rows. */
  tug?: { opponent: TugOpponentId };
};

export type XidachHistory = {
  role: "banker" | "player";
  /**
   * For a player: the banker. For the banker: the players in seat order, [] when nobody bet. `amount`: cookies this
   * row's member won (+) or lost (-) against that person, 0 = tie, null = round not finished.
   */
  others: { displayName: string | null; amount: number | null }[];
};

export type GrantedItem = PointsHistoryItem & {
  member: { id: string; displayName: string | null };
};

/** D217: a recipient sees every manual grant as given by the system, so the granter never leaves the server in their own history. */
export function hideGranterOnGrants(item: PointsHistoryItem): PointsHistoryItem {
  return item.source === "grant" ? { ...item, actor: null } : item;
}

export type PointsBalanceDto = {
  month: string;
  spend: number;
  earnedThisMonth: number;
  earnedAllTime: number;
};

/** What a ledger query returns for the history (never `ref`). `work_date` is set only for `checkin` and `checkin_early`, whose `created_at` is null. */
export type PointsHistoryRow = {
  id: string;
  amount: number;
  source: PointsSource;
  reason: string | null;
  reverses: string | null;
  work_date: string | null;
  created_at: string | null;
  earn_month: string;
  by_system: boolean;
  actor_name: string | null;
  reversed: boolean;
  lottery_draw_no?: number | null;
  lottery_number?: number | null;
  lottery_jackpot_share?: number | null;
  lottery_two_digit_count?: number | null;
  gift_member_id?: string | null;
  gift_member_name?: string | null;
  battle_opponent_id?: string | null;
  battle_opponent_name?: string | null;
  xidach?: XidachHistory | null;
  /** `TUG_OPPONENTS.no`. */
  tug_opponent?: number | null;
};

export function toHistoryItem(r: PointsHistoryRow): PointsHistoryItem {
  const checkin = isWorkDateSource(r.source);
  const date = checkin && r.work_date ? r.work_date : workDateUtc7(new Date(r.created_at ?? ""));
  const tug = r.tug_opponent == null ? null : opponentByNo(r.tug_opponent);
  return {
    id: r.id,
    amount: r.amount,
    source: r.source,
    reason: r.reason,
    date,
    createdAt: checkin ? null : r.created_at,
    actor: r.by_system ? null : { displayName: r.actor_name },
    reverses: r.reverses,
    reversed: r.reversed,
    earnMonth: r.earn_month,
    lottery:
      r.lottery_draw_no == null
        ? null
        : {
            drawNo: r.lottery_draw_no,
            number: r.lottery_number == null ? null : formatNumber(r.lottery_number),
            ...(r.source === "lottery_prize"
              ? {
                  jackpotShare: r.lottery_jackpot_share ?? null,
                  twoDigitCount: r.lottery_two_digit_count ?? null,
                }
              : {}),
          },
    ...(r.gift_member_id
      ? { gift: { member: { id: r.gift_member_id, displayName: r.gift_member_name ?? null } } }
      : {}),
    ...(r.battle_opponent_id
      ? {
          battle: {
            opponent: { id: r.battle_opponent_id, displayName: r.battle_opponent_name ?? null },
          },
        }
      : {}),
    ...(r.xidach ? { xidach: r.xidach } : {}),
    ...(tug ? { tug: { opponent: tug.id } } : {}),
  };
}

export type PointsPublicSettings = Omit<
  PointsSettings,
  "managerGrantCap" | "managerWeeklyBudget" | "adminGrantCap"
>;

/** PTS-02: any member reads whether points are on and the public values; the grant limits stay with Managers and Admins. The music prices are public (PTS-12). */
export function toPublicSettings(s: PointsSettings): PointsPublicSettings {
  const { managerGrantCap: _a, managerWeeklyBudget: _b, adminGrantCap: _c, ...pub } = s;
  return pub;
}

export type LotteryPrizeParts = { jackpot: number; twoDigitCount: number; twoDigitAmount: number };

/**
 * PTS-05 / PTS-14: the parts of a SiLoteri prize row that holds 2-digit prizes (D219), else null (the plain label).
 * The 2-digit amount is the row's ledger amount minus the jackpot share.
 */
export function lotteryPrizeParts(
  item: Pick<PointsHistoryItem, "source" | "amount" | "lottery">,
): LotteryPrizeParts | null {
  if (item.source !== "lottery_prize") return null;
  const count = item.lottery?.twoDigitCount;
  const jackpot = item.lottery?.jackpotShare;
  if (typeof count !== "number" || !Number.isSafeInteger(count) || count <= 0) return null;
  if (typeof jackpot !== "number" || !Number.isSafeInteger(jackpot) || jackpot < 0) return null;
  const twoDigitAmount = item.amount - jackpot;
  return twoDigitAmount > 0 ? { jackpot, twoDigitCount: count, twoDigitAmount } : null;
}
