import {
  POINTS_PAGE_MAX,
  lotteryPrizeParts,
  type LotteryPrizeParts,
  type PointsHistoryItem,
} from "@/lib/points/history";
import type { PointsSource } from "@/lib/points/sources";

/** Credits worth a celebration (PTS-14, OQ-212). Explicit: `EARNING_SOURCES` includes `reversal`. */
export const CELEBRATED_SOURCES: readonly PointsSource[] = [
  "checkin",
  "checkin_early",
  "device_return_on_time",
  "profile_complete",
  "kudos",
  "grant",
  "mission",
  "lottery_prize",
  "gift_received",
];

/** One read of up to 50 own history rows (OQ-214). */
export const CELEBRATION_READ_LIMIT = POINTS_PAGE_MAX;
export const CELEBRATION_LINE_CAP = 4;

export type CelebrationMarker =
  | { kind: "unavailable" }
  | { kind: "none" }
  | { kind: "id"; id: string };

export type CelebrationFrom = { kind: "system" } | { kind: "person"; name: string | null };

export type CelebrationLine =
  | {
      kind: "checkin";
      date: string;
      isToday: boolean;
      first: number | null;
      early: number | null;
    }
  | { kind: "kudos" | "grant"; amount: number; from: CelebrationFrom; reason: string | null }
  | { kind: "mission"; amount: number; reason: string | null }
  | { kind: "gift"; amount: number; from: string | null; reason: string | null }
  | {
      kind: "lottery";
      amount: number;
      drawNo: number | null;
      parts: LotteryPrizeParts | null;
    }
  | { kind: "auto"; source: "device_return_on_time" | "profile_complete"; amount: number };

export type CelebrationResult =
  | { kind: "none" }
  | { kind: "move"; newestId: string }
  | {
      kind: "celebrate";
      newestId: string;
      total: number;
      lines: CelebrationLine[];
      more: number;
    };

export function isCelebratedCredit(
  item: Pick<PointsHistoryItem, "amount" | "source" | "reversed">,
): boolean {
  return item.amount > 0 && !item.reversed && CELEBRATED_SOURCES.includes(item.source);
}

const from = (item: PointsHistoryItem): CelebrationFrom =>
  item.actor === null ? { kind: "system" } : { kind: "person", name: item.actor.displayName };

/**
 * Picks what to celebrate from the newest-first own history page. "Newer than the marker" is the position in the
 * page (ids are uuids; check-in rows carry no time). Pure.
 */
export function selectCelebration(input: {
  items: readonly PointsHistoryItem[];
  marker: CelebrationMarker;
  today: string;
}): CelebrationResult {
  const { items, marker, today } = input;
  if (marker.kind === "unavailable" || items.length === 0) return { kind: "none" };
  const newestId = items[0].id;
  if (marker.kind === "none") return { kind: "move", newestId };
  const idx = items.findIndex((i) => i.id === marker.id);
  if (idx === 0) return { kind: "none" };
  const fresh = idx > 0 ? items.slice(0, idx) : items;
  const credits = fresh.filter(isCelebratedCredit);
  if (credits.length === 0) return { kind: "move", newestId };

  const lines: CelebrationLine[] = [];
  let total = 0;
  for (const c of credits) {
    total += c.amount;
    if (c.source === "checkin" || c.source === "checkin_early") {
      const key = c.source === "checkin" ? "first" : "early";
      const open = lines.find(
        (l): l is Extract<CelebrationLine, { kind: "checkin" }> =>
          l.kind === "checkin" && l.date === c.date && l[key] === null,
      );
      if (open) open[key] = c.amount;
      else
        lines.push({
          kind: "checkin",
          date: c.date,
          isToday: c.date === today,
          first: key === "first" ? c.amount : null,
          early: key === "early" ? c.amount : null,
        });
    } else if (c.source === "kudos" || c.source === "grant") {
      lines.push({ kind: c.source, amount: c.amount, from: from(c), reason: c.reason });
    } else if (c.source === "gift_received") {
      lines.push({
        kind: "gift",
        amount: c.amount,
        from: c.gift?.member.displayName ?? c.actor?.displayName ?? null,
        reason: c.reason,
      });
    } else if (c.source === "mission") {
      lines.push({ kind: "mission", amount: c.amount, reason: c.reason });
    } else if (c.source === "lottery_prize") {
      lines.push({
        kind: "lottery",
        amount: c.amount,
        drawNo: c.lottery?.drawNo ?? null,
        parts: lotteryPrizeParts(c),
      });
    } else if (c.source === "device_return_on_time" || c.source === "profile_complete") {
      lines.push({ kind: "auto", source: c.source, amount: c.amount });
    }
  }
  return {
    kind: "celebrate",
    newestId,
    total,
    lines: lines.slice(0, CELEBRATION_LINE_CAP),
    more: Math.max(0, lines.length - CELEBRATION_LINE_CAP),
  };
}
