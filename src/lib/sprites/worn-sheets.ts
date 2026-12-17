import type { CharacterLook } from "./character";
import { parseUploadedItemKey } from "./wardrobe";
import type { UploadSlot } from "@/lib/wardrobe/types";

/** An uploaded sheet a look needs: item id, sheet version and the slot its sheet is cut for. */
export type WornRef = { id: string; version: number; slot: UploadSlot };

/**
 * The uploaded sheets worn by `looks`, deduped by id and version and sorted. A top and an outfit are both the top
 * layer (`top`); the pants part of an outfit is the same key, so it adds nothing. `pets` are pet draw keys (`pet.u-<id>-<ver>`);
 * builtin pets and null looks add none.
 */
export function uploadedRefsOf(
  looks: Iterable<CharacterLook | null | undefined>,
  pets: Iterable<string | null | undefined> = [],
): WornRef[] {
  const seen = new Map<string, WornRef>();
  const add = (key: string | null | undefined, slot: UploadSlot) => {
    const p = key ? parseUploadedItemKey(key) : null;
    if (p) seen.set(`${p.id}@${p.version}`, { id: p.id, version: p.version, slot });
  };
  for (const look of looks) {
    if (!look) continue;
    add(look.top?.item, "top");
    add(look.face, "face");
    add(look.headwear?.item, "headwear");
  }
  for (const pet of pets) if (pet?.startsWith("pet.")) add(pet.slice(4), "pet");
  return [...seen.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, r]) => r);
}

/** A stable key of a ref set, to memoise on. */
export function refsKey(refs: readonly WornRef[]): string {
  return refs.map((r) => `${r.id}@${r.version}:${r.slot}`).join(",");
}
