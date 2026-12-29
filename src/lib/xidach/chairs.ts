/**
 * The member's own side of GAM-16 *Sitting at the table*: which chair of the large set is theirs and whether someone
 * else now has the chair this tab sat on. The server decides who may sit; this only drives the map. Pure code.
 */
import type { PositionWrite } from "@/lib/realtime/position-queue";
import type { RoomPositionDto } from "@/lib/realtime/positions";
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
