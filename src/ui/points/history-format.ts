import type { PointsHistoryItem } from "@/lib/points/history";
import type { PointsSource } from "@/lib/points/sources";
import { pointsCopy } from "../copy/points";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MINUS = "−";
const number = new Intl.NumberFormat("en");

/** "2026-12-09" -> "9 Dec 2026". The server date is already UTC+7; no `Date` or time zone is used. Malformed input is returned as is. */
export function formatPointsDate(date: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return date;
  const month = Number(m[2]);
  if (month < 1 || month > 12) return date;
  return `${Number(m[3])} ${MONTHS[month - 1]} ${m[1]}`;
}

/** "2026-12" -> "Dec 2026". */
export function formatMonth(month: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return month;
  return `${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

export const formatPoints = (n: number): string =>
  n < 0 ? `${MINUS}${number.format(-n)}` : number.format(n);

export const amountText = (n: number): string => (n < 0 ? formatPoints(n) : `+${formatPoints(n)}`);

export const amountSpoken = (n: number): string =>
  n < 0 ? pointsCopy.history.minus(-n) : pointsCopy.history.plus(n);

/** An unknown source (a later one after a rollback) gets a neutral label instead of nothing. */
export const sourceLabel = (source: PointsSource): string =>
  (pointsCopy.sources as Record<string, string | undefined>)[source] ??
  pointsCopy.history.otherSource;

const GRANTER_SOURCES: readonly PointsSource[] = ["grant", "mission", "kudos"];

/** "From Lan" for grants, missions and kudos; null for system sources and entries with no actor. */
export function granterText(item: Pick<PointsHistoryItem, "source" | "actor">): string | null {
  if (!GRANTER_SOURCES.includes(item.source) || item.actor === null) return null;
  return item.actor.displayName === null
    ? pointsCopy.history.fromAdmin
    : pointsCopy.history.fromPerson(item.actor.displayName);
}

/** Whole positive rows that are not purchases, reversals or already reversed (PTS-03, OQ-149). */
export const canReverse = (
  item: Pick<PointsHistoryItem, "source" | "amount" | "reversed">,
): boolean =>
  item.amount > 0 && item.source !== "purchase" && item.source !== "reversal" && !item.reversed;
