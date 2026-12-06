import { SEED_COLOURS, SEED_HAIR_STYLES, COLOUR_KINDS } from "@/lib/character-options/seed";
import { SEED_WARDROBE_ITEMS } from "@/lib/wardrobe/seed";
import type { LookOptions } from "./types";

const uuid = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

/** The seeded options of an org with stable fake uuids (tests only); `id("skin.0")`, `id("style.1")`, `id("item.casual")`. */
export function seededOptions(): { opts: LookOptions; id: (name: string) => string } {
  const ids = new Map<string, string>();
  let n = 1;
  const mint = (name: string) => {
    const v = uuid(n++);
    ids.set(name, v);
    return v;
  };
  const opts: LookOptions = {
    colours: Object.fromEntries(
      COLOUR_KINDS.map((k) => [k, []]),
    ) as unknown as LookOptions["colours"],
    hairStyles: [],
    items: [],
  };
  for (const c of SEED_COLOURS) {
    opts.colours[c.kind].push({
      id: mint(c.builtinKey),
      builtinKey: c.builtinKey,
      hex: c.hex,
      hidden: false,
    });
  }
  for (const s of SEED_HAIR_STYLES) {
    opts.hairStyles.push({ id: mint(`style.${s.styleKey}`), styleKey: s.styleKey, hidden: false });
  }
  for (const i of SEED_WARDROBE_ITEMS) {
    opts.items.push({
      id: mint(`item.${i.builtinKey}`),
      slot: i.slot,
      builtinKey: i.builtinKey,
      hairMode: i.hairMode,
      recolourable: i.recolourable,
      hidden: false,
      imageVersion: null,
    });
  }
  return { opts, id: (name) => ids.get(name)! };
}

export const hide = (rows: { id: string; hidden: boolean }[], id: string) => {
  const r = rows.find((x) => x.id === id)!;
  r.hidden = true;
};
