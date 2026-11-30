import { foldText } from "@/lib/search/fold";
import type { PaletteEntry } from "./palette";

export type PaletteGroup = { group: string; entries: PaletteEntry[] };

/** Narrow the palette by item name; a group-name match keeps the whole group. Order is kept. */
export function filterPalette(groups: PaletteGroup[], query: string): PaletteGroup[] {
  const q = foldText(query.trim());
  if (q === "") return groups;
  const out: PaletteGroup[] = [];
  for (const g of groups) {
    if (foldText(g.group).includes(q)) {
      out.push(g);
      continue;
    }
    const entries = g.entries.filter((e) => foldText(e.name).includes(q));
    if (entries.length > 0) out.push({ group: g.group, entries });
  }
  return out;
}

/** Escape in the search box clears a non-empty query; every other key is left alone. */
export function paletteSearchKey(key: string, query: string): "clear" | "ignore" {
  return key === "Escape" && query !== "" ? "clear" : "ignore";
}
