import { foldText } from "@/lib/search/fold";
import type { CharacterLook } from "@/lib/sprites/character";

/** Cookie board rules (PTS-08, D226). Pure: the server feeds it the aggregated rows of one org. */
export const RANKING_TOP = 10;

export const RANKING_BOARDS = ["richest", "earners", "spenders"] as const;
export type RankingBoard = (typeof RANKING_BOARDS)[number];

export type RankRow = { memberId: string; displayName: string; points: number };
export type RankedRow = RankRow & { rank: number };
export type RankingOwn = { rank: number | null; points: number };

export type RankingItem = {
  rank: number;
  /** For the profile photo fetch (`/api/members/[id]/photo`, D227); members already see each other's ids in chat. */
  memberId: string;
  displayName: string;
  /** The member has a profile photo (POR-05); the view shows it and falls back to the pixel head (D227). */
  hasPhoto: boolean;
  photoVersion: number;
  character: CharacterLook;
  points: number;
  isMe: boolean;
};
export type RankingDto = {
  board: RankingBoard;
  /** `YYYY-MM-DD`, the UTC+7 Monday of the ranked week; null for the richest board. */
  weekStart: string | null;
  items: RankingItem[];
  /** null: the caller has no member row (super-admin). `rank: null`: not ranked yet. */
  own: RankingOwn | null;
};

const byCode = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Points desc, then display name (case and diacritics folded), then raw name, then member id. */
export function compareRankRows(a: RankRow, b: RankRow): number {
  return (
    b.points - a.points ||
    byCode(foldText(a.displayName), foldText(b.displayName)) ||
    byCode(a.displayName, b.displayName) ||
    byCode(a.memberId, b.memberId)
  );
}

/** Drops 0 and negative points, sorts, and gives ties one shared rank (competition ranking: 1, 1, 3). */
export function rankRows(rows: readonly RankRow[]): RankedRow[] {
  const sorted = rows.filter((r) => r.points > 0).sort(compareRankRows);
  const out: RankedRow[] = [];
  sorted.forEach((r, i) => {
    const prev = out[i - 1];
    out.push({ ...r, rank: prev && prev.points === r.points ? prev.rank : i + 1 });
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
  return { top, own: mine ? { rank: mine.rank, points: mine.points } : { rank: null, points: 0 } };
}
