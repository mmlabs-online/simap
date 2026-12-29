import {
  lotteryPrizeParts,
  type PointsHistoryItem,
  type XidachHistory,
} from "@/lib/points/history";
import { isNotReversible, type PointsSource } from "@/lib/points/sources";
import { cookieNumber } from "../copy/cookies";
import { pointsCopy } from "../copy/points";
import { tugOpponentNames } from "../copy/tug";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-09" -> "9 Dec 2026". The server date is already UTC+7; no `Date` or time zone is used. Malformed input is returned as is. */
export function formatPointsDate(date: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return date;
  const month = Number(m[2]);
  if (month < 1 || month > 12) return date;
  return `${Number(m[3])} ${MONTHS[month - 1]} ${m[1]}`;
}

/** "2026-12-10" -> "10 Dec" (no year). Malformed input is returned as is. */
export function formatDayMonth(date: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return date;
  const month = Number(m[2]);
  if (month < 1 || month > 12) return date;
  return `${Number(m[3])} ${MONTHS[month - 1]}`;
}

/** "2026-12" -> "Dec 2026". */
export function formatMonth(month: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return month;
  return `${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

export const formatPoints = (n: number): string => cookieNumber(n);

export const amountText = (n: number): string => (n < 0 ? formatPoints(n) : `+${formatPoints(n)}`);

export const amountSpoken = (n: number): string =>
  n < 0 ? pointsCopy.history.minus(-n) : pointsCopy.history.plus(n);

/** An unknown source (a later one after a rollback) gets a neutral label instead of nothing. */
export const sourceLabel = (source: PointsSource): string =>
  (pointsCopy.sources as Record<string, string | undefined>)[source] ??
  pointsCopy.history.otherSource;

/** Member view: "From the system" for grants (D217, whoever granted). Admin view keeps the real granter. "From Lan" for missions; null for other sources and entries with no actor. */
export function granterText(
  item: Pick<PointsHistoryItem, "source" | "actor">,
  member = false,
): string | null {
  if (item.source === "grant" && member) return pointsCopy.history.fromSystem;
  if ((item.source !== "mission" && item.source !== "grant") || item.actor === null) return null;
  return item.actor.displayName === null
    ? pointsCopy.history.fromAdmin
    : pointsCopy.history.fromPerson(item.actor.displayName);
}

/**
 * GAM-17: a player's row names the banker and the result, the banker's rows the players and each result. A hold of which
 * nothing came back has no return row, so it says the result itself.
 */
function xidachLabel(
  item: Pick<PointsHistoryItem, "source"> & { amount?: number },
  { role, others }: XidachHistory,
): string {
  const copy = pointsCopy.history.xidach;
  const base = sourceLabel(item.source);
  const join = (...parts: string[]) => [base, ...parts].join(" · ");
  const name = (o: XidachHistory["others"][number]) => o.displayName ?? copy.someone;
  const finished = others.every((o) => o.amount !== null);
  const against = (o: XidachHistory["others"][number]) =>
    o.amount! > 0
      ? copy.won(o.amount!, name(o))
      : o.amount! < 0
        ? copy.lost(-o.amount!, name(o))
        : copy.tie(name(o));
  const hold = item.source === "xidach_hold";
  const nothingBack =
    hold &&
    others.length > 0 &&
    finished &&
    others.reduce((sum, o) => sum + o.amount!, 0) === item.amount;
  if (role === "player") {
    const banker = others[0];
    if (!banker) return base;
    if (!hold && finished) return join(against(banker));
    const held = copy.banker(name(banker));
    return nothingBack ? join(held, copy.lostAll(-banker.amount!)) : join(held);
  }
  // Only a cancelled round returns a bank that nobody bet against.
  if (others.length === 0) return join(hold ? copy.asBanker : copy.noBets);
  const results = nothingBack || (!hold && finished);
  return join(
    copy.asBanker,
    results ? others.map(against).join(", ") : copy.players(others.map(name)),
  );
}

/** The row label: "Cookie from Lan" for kudos (OQ-187, so no separate "From Lan" line), "Gift to/from Lan" for gifts (PTS-16), "… · vs Lan" for pet battles (GAM-12), "… · Buffalo" for tug-of-war (GAM-22), else the source label. */
export function entryLabel(
  item: Pick<PointsHistoryItem, "source" | "actor"> & {
    amount?: number;
    lottery?: PointsHistoryItem["lottery"];
    gift?: PointsHistoryItem["gift"];
    battle?: PointsHistoryItem["battle"];
    xidach?: PointsHistoryItem["xidach"];
    tug?: PointsHistoryItem["tug"];
  },
): string {
  if (item.xidach) return xidachLabel(item, item.xidach);
  if (item.tug) return `${sourceLabel(item.source)} · ${tugOpponentNames[item.tug.opponent]}`;
  if (item.lottery && item.source === "lottery_ticket" && item.lottery.number !== null) {
    return pointsCopy.history.lotteryTicket(item.lottery.number, item.lottery.drawNo);
  }
  if (item.lottery && item.source === "lottery_prize") {
    return pointsCopy.history.lotteryPrize(
      item.lottery.drawNo,
      lotteryPrizeParts({ source: item.source, amount: item.amount ?? 0, lottery: item.lottery }),
    );
  }
  if (item.source === "gift_sent" || item.source === "gift_received") {
    const name = item.gift?.member.displayName;
    if (!name) return sourceLabel(item.source);
    return item.source === "gift_sent"
      ? pointsCopy.history.giftTo(name)
      : pointsCopy.history.giftFrom(name);
  }
  if (item.battle?.opponent.displayName) {
    return pointsCopy.history.versus(sourceLabel(item.source), item.battle.opponent.displayName);
  }
  if (item.source !== "kudos") return sourceLabel(item.source);
  return item.actor?.displayName
    ? pointsCopy.history.cookieFrom(item.actor.displayName)
    : sourceLabel(item.source);
}

/** Whole positive earned rows: not spends, refunds, reversals or already reversed (PTS-03, OQ-149). */
export const canReverse = (
  item: Pick<PointsHistoryItem, "source" | "amount" | "reversed">,
): boolean => item.amount > 0 && !isNotReversible(item.source) && !item.reversed;
