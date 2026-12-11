import { foldText } from "@/lib/search/fold";
import { earnMonthUtc7 } from "@/lib/points/month";
import type { CharacterLook } from "@/lib/sprites/character";

/** Monthly ranking rules (PTS-08, OQ-151). Pure: the server feeds it the aggregated rows of one org. */
export const RANKING_TOP = 10;

export type RankingWhich = "current" | "previous";

export type RankRow = { memberId: string; displayName: string; earned: number };
export type RankedRow = RankRow & { rank: number };
export type RankingOwn = { rank: number | null; points: number };

export type RankingItem = {
  rank: number;
  displayName: string;
  character: CharacterLook;
  points: number;
  isMe: boolean;
};
export type RankingDto = {
  which: RankingWhich;
  /** `YYYY-MM`, the UTC+7 month ranked. */
  month: string;
  items: RankingItem[];
  /** null: the caller has no member row (super-admin). `rank: null`: not ranked yet. */
  own: RankingOwn | null;
};

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])-01$/;

/** The month before `YYYY-MM-01`, by string (the months are UTC+7 months, so no Date math). Throws on other input. */
export function previousEarnMonth(m: string): string {
  const hit = MONTH_RE.exec(m);
  if (!hit) throw new Error("not a month start");
  let year = Number(hit[1]);
  let month = Number(hit[2]) - 1;
  if (month === 0) {
    year -= 1;
    month = 12;
  }
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-01`;
}

/** The ranked month (`YYYY-MM-01`) for the request. */
export function rankingMonth(which: RankingWhich, now: Date): string {
  const current = earnMonthUtc7(now);
  return which === "current" ? current : previousEarnMonth(current);
}

const byCode = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Earned desc, then display name (case and diacritics folded), then raw name, then member id. */
export function compareRankRows(a: RankRow, b: RankRow): number {
  return (
    b.earned - a.earned ||
    byCode(foldText(a.displayName), foldText(b.displayName)) ||
    byCode(a.displayName, b.displayName) ||
    byCode(a.memberId, b.memberId)
  );
}

/** Drops 0 and negative earned, sorts, and gives ties one shared rank (competition ranking: 1, 1, 3). */
export function rankRows(rows: readonly RankRow[]): RankedRow[] {
  const sorted = rows.filter((r) => r.earned > 0).sort(compareRankRows);
  const out: RankedRow[] = [];
  sorted.forEach((r, i) => {
    const prev = out[i - 1];
    out.push({ ...r, rank: prev && prev.earned === r.earned ? prev.rank : i + 1 });
  });
  return out;
}

/** The first `limit` ranked rows (flagged for the caller) and the caller's own rank. */
export function topAndOwn(
  ranked: readonly RankedRow[],
  meId: string | null,
  limit: number = RANKING_TOP,
): { top: (RankedRow & { isMe: boolean })[]; own: RankingOwn | null } {
  const top = ranked
    .slice(0, limit)
    .map((r) => ({ ...r, isMe: meId !== null && r.memberId === meId }));
  if (meId === null) return { top, own: null };
  const mine = ranked.find((r) => r.memberId === meId);
  return { top, own: mine ? { rank: mine.rank, points: mine.earned } : { rank: null, points: 0 } };
}
