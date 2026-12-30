/**
 * The member's own side of GAM-16 *Sitting at the table*: which chair of the large set is theirs and whether someone
 * else now has the chair this tab sat on; and who is drawn on which chair. The server decides who may sit; this only
 * drives the map. Pure code.
 */
import type { PositionWrite } from "@/lib/realtime/position-queue";
import type { RoomPositionDto } from "@/lib/realtime/positions";
import { followKey, type Motion } from "@/lib/sprites/move";
import type { Tile } from "@/lib/sprites/walk-path";
import { XIDACH_CHAIRS, XIDACH_LARGE_KEY } from "@/lib/sprites/xidach";
import { ownHand } from "./sheet";
import type { RoundView } from "./view";

/** The room of the own round and the chair there: 0 = banker, 1 to 6 = player seat. */
export type OwnChair = { roomId: string; index: number };

/** The placed table as `xidachTableRect` gives it. */
type Table = { key: string; tileX: number; tileY: number };

/** The chair of the viewer in this round while it runs or is in its reveal (by server time), else null. */
export function ownChairIndex(round: RoundView, now: number): number | null {
  if (round.status === "cancelled") return null;
  if (round.status === "finished" && !(now < Date.parse(round.deadlineAt ?? ""))) return null;
  if (round.you === "banker") return 0;
  const hand = ownHand(round);
  return hand && "seat" in hand ? hand.seat : null;
}

/** The tile of a chair; null without the large set. */
export function chairTile(table: Table | null, index: number): Tile | null {
  const c = XIDACH_CHAIRS[index];
  return table?.key === XIDACH_LARGE_KEY && c
    ? { x: table.tileX + c.x, y: table.tileY + c.y }
    : null;
}

/**
 * What a click on a tile is, as far as the chairs go: the way back to the own one, a chair that moves nobody, or none
 * of their business (no chair, or the one the character is on).
 */
export function chairClick(i: {
  sitSpots: Readonly<Record<string, { chair?: number }>>;
  tile: Tile;
  ownChair: Tile | null;
  /** The sit spot the own character is on or walks to. */
  on: Tile | null;
}): "own" | "others" | null {
  if (i.sitSpots[`${i.tile.x},${i.tile.y}`]?.chair === undefined) return null;
  const is = (t: Tile | null) => t !== null && t.x === i.tile.x && t.y === i.tile.y;
  if (is(i.ownChair)) return "own";
  return is(i.on) ? null : "others";
}

/**
 * Whether the own character was made to stand up: this tab's last confirmed position was a chair, the adopted entry is
 * elsewhere, and the same read shows another member on that chair. A walk from another tab leaves the chair empty.
 */
export function lostChair(i: {
  table: Table | null;
  ack: PositionWrite | null;
  entry: PositionWrite;
  positions: readonly RoomPositionDto[];
  ownMemberId: string;
}): boolean {
  const { ack, entry } = i;
  if (ack?.kind !== "move" || !ack.sit) return false;
  const at = (t: Tile) => t.x === ack.x && t.y === ack.y;
  if (
    !XIDACH_CHAIRS.some((_, n) => {
      const t = chairTile(i.table, n);
      return t !== null && at(t);
    })
  )
    return false;
  if (entry.kind === "move" && at(entry)) return false;
  return i.positions.some((p) => p.memberId !== i.ownMemberId && p.sit && at(p));
}

export type ChairPerson = {
  chair: number;
  /** The key of the character's follow elements (`followKey`). */
  key: string;
  /** The round's participant of this chair: their name leaves the place. */
  participant: boolean;
};

/**
 * Who rests on which chair, in chair order: one person a chair, its participant before anyone else. A character that
 * still walks is on none.
 */
export function chairPeople(
  motions: readonly Motion[],
  round: Pick<RoundView, "banker" | "players"> | null,
): ChairPerson[] {
  const owner = (chair: number) =>
    chair === 0 ? round?.banker.memberId : round?.players.find((p) => p.seat === chair)?.memberId;
  const byChair = new Map<number, ChairPerson>();
  for (const m of motions) {
    if (m.walk !== null || m.rest.kind !== "sit" || m.rest.chair === undefined) continue;
    const chair = m.rest.chair;
    const participant = owner(chair) === m.memberId;
    if (byChair.has(chair) && !participant) continue;
    byChair.set(chair, { chair, key: followKey(m), participant });
  }
  return [...byChair.values()].sort((a, b) => a.chair - b.chair);
}
