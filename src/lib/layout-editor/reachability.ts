import type { ItemSpecLookup } from "@/lib/sprites/item-spec";
import { pathFromDoor, walkGrid } from "@/lib/sprites/walk-path";
import { XIDACH_CHAIRS, XIDACH_LARGE_KEY } from "@/lib/sprites/xidach";
import { draftToRoomLayout } from "./draft";
import { draftShapes } from "./seat-sets";
import type { Draft } from "./types";

export type DraftWarnings = {
  /** The room has seats but no usable door (none, or every tile beside it is blocked). */
  noDoor: boolean;
  /** Seats whose chair has no path from a door (PRE-07); empty while `noDoor` is set. `code` is null for a new desk. */
  unreachable: { key: string; code: string | null }[];
};

/** Layout warnings for the editor (PRE-07). Informational only: nothing here gates a save. */
export function draftWarnings(draft: Draft, specs: ItemSpecLookup): DraftWarnings {
  const out: DraftWarnings = { noDoor: false, unreachable: [] };
  const seats = draft.items.filter((i) => i.kind === "seat");
  if (seats.length === 0) return out;
  const grid = walkGrid(draftToRoomLayout(draft), specs, draftShapes(draft));
  for (const s of seats) {
    const r = pathFromDoor(grid, s.seatId ?? s.key);
    if (r.ok) continue;
    if (r.reason === "no_door") out.noDoor = true;
    else out.unreachable.push({ key: s.key, code: s.code });
  }
  if (out.noDoor) out.unreachable = [];
  return out;
}

/** OQ-289: a lobby has no usable door (no walk entry). Informational like `draftWarnings`; never gates a save. */
export function lobbyNoDoor(draft: Draft, specs: ItemSpecLookup): boolean {
  return walkGrid(draftToRoomLayout(draft), specs, draftShapes(draft)).entries.length === 0;
}

/**
 * GAM-13 *Room behind the banker*: the banker's chair is reached only from the three tiles directly above columns 2 to 4
 * of the large set; true when a set has none free. Informational like `draftWarnings`; never gates a save.
 */
export function bankerBlocked(draft: Draft, specs: ItemSpecLookup): boolean {
  const sets = draft.items.filter((i) => i.kind === "fixture" && i.sprite === XIDACH_LARGE_KEY);
  if (sets.length === 0) return false;
  const grid = walkGrid(draftToRoomLayout(draft), specs, draftShapes(draft));
  const banker = XIDACH_CHAIRS[0]!;
  return sets.some((set) => {
    const y = set.y + banker.y - 1;
    if (y < 0) return true;
    return [-1, 0, 1].every((dx) => {
      const x = set.x + banker.x + dx;
      return x < 0 || x >= grid.w || !grid.free[y * grid.w + x];
    });
  });
}
