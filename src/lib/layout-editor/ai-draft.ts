import type { AiLayoutResult } from "@/lib/layout-ai/types";
import { anchorKey, type SeatShapeRef } from "@/lib/seat-sets/shape";
import type { SeatSetDto } from "@/lib/seat-sets/types";
import type { ItemSpecLookup } from "@/lib/sprites/item-spec";
import { checkLayoutRulesSpec } from "@/lib/validate/layout";
import { resizeRoom, rulesInput, withoutDeskFixtures } from "./draft";
import { seatSetOf, toShapeRef } from "./seat-sets";
import type { Draft, EditorItem, SeatRef } from "./types";

export type AiDraftCounts = { reused: number; newSeats: number; removed: number; unplaced: number };

export type AiDraftResult =
  | { ok: true; draft: Draft; counts: AiDraftCounts }
  | { ok: false; reason: "stale" | "seats_changed" | "invalid" };

/**
 * The generated layout as an unsaved editor draft (D110, D113). `base` is the editor baseline, the saved state the
 * server built the layout from. Existing seats keep id, code and set; fixtures are replaced; every base seat is
 * accounted for exactly once across `seats`, `removedSeatIds` and `unplacedSeatIds`.
 */
export function draftFromAiResult(
  result: AiLayoutResult,
  base: Draft,
  seatSets: readonly SeatSetDto[],
  specs: ItemSpecLookup,
): AiDraftResult {
  const fail = (reason: "stale" | "seats_changed" | "invalid") => ({ ok: false as const, reason });
  if (result.w !== base.w || result.h !== base.h) return fail("stale");

  const known = new Map<string, SeatRef>();
  for (const i of base.items) {
    if (i.kind === "seat" && i.seatId !== null) {
      known.set(i.seatId, { id: i.seatId, code: i.code ?? "", ...(i.set ? { set: i.set } : {}) });
    }
  }
  for (const t of base.tray) known.set(t.id, t);

  const seen = new Set<string>();
  const claim = (id: string | null): boolean => {
    if (id === null) return true;
    if (!known.has(id) || seen.has(id)) return false;
    seen.add(id);
    return true;
  };
  const ids = [
    ...result.seats.map((s) => s.seatId),
    ...result.removedSeatIds,
    ...result.unplacedSeatIds,
  ];
  if (!ids.every(claim) || seen.size !== known.size) return fail("seats_changed");

  const items: EditorItem[] = result.fixtures.map((f, n) => ({
    key: `f:${n}`,
    kind: "fixture",
    sprite: f.sprite,
    x: f.x,
    y: f.y,
    rotation: f.rotation,
    seatId: null,
    code: null,
  }));
  let nextKey = items.length;
  let newSeats = 0;
  for (const s of result.seats) {
    const pos = { x: s.x, y: s.y, rotation: s.rotation };
    if (s.seatId !== null) {
      const ref = known.get(s.seatId)!;
      items.push({
        key: `s:${ref.id}`,
        kind: "seat",
        sprite: anchorKey(seatSetOf(ref)),
        ...pos,
        seatId: ref.id,
        code: ref.code,
        ...(ref.set ? { set: ref.set } : {}),
      });
      continue;
    }
    let set: SeatShapeRef | undefined;
    if (s.setId !== null) {
      const dto = seatSets.find((x) => x.id === s.setId);
      set = (dto && toShapeRef(dto)) || undefined;
      if (!set) return fail("invalid");
    }
    items.push({
      key: `n:${nextKey++}`,
      kind: "seat",
      sprite: anchorKey(seatSetOf({ set })),
      ...pos,
      seatId: null,
      code: null,
      ...(set ? { set } : {}),
    });
    newSeats++;
  }

  const draft: Draft = {
    w: base.w,
    h: base.h,
    floors: result.floors.map((z) => ({ ...z })),
    items,
    tray: result.unplacedSeatIds.map((id) => known.get(id)!),
    removed: result.removedSeatIds.map((id) => known.get(id)!),
    nextKey,
  };
  if (!checkLayoutRulesSpec(rulesInput(draft), specs).ok) return fail("invalid");
  if (withoutDeskFixtures(draft, specs).dropped > 0) return fail("invalid");
  return {
    ok: true,
    draft,
    counts: {
      reused: result.seats.length - newSeats,
      newSeats,
      removed: draft.removed.length,
      unplaced: draft.tray.length,
    },
  };
}

/** The baseline at the size the server just saved (same floor rule as the editor's resize), or null when items would be cut. */
export function rebasedToSize(
  baseline: Draft,
  w: number,
  h: number,
  specs: ItemSpecLookup,
): Draft | null {
  const r = resizeRoom(baseline, w, h, specs);
  return r.ok ? r.draft : null;
}
