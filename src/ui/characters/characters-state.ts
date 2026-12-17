import {
  CHARACTER_OPTION_LIMITS,
  COLOUR_KINDS,
  type CharacterOptionsDto,
  type ColourCreateValue,
  type ColourDto,
  type ColourKind,
  type HairStyleDto,
  type OptionPatchValue,
} from "@/lib/character-options/types";
import type { AvatarView } from "@/lib/sprites/avatar";
import { NO_RECOLOUR, type CharacterLook } from "@/lib/sprites/character";
import type { SpriteManifest } from "@/lib/sprites/types";
import { itemKeyPrefix, uploadedItemKey } from "@/lib/sprites/wardrobe";
import { atLeastTier, type Tier } from "@/lib/tier";
import {
  WARDROBE_LIMITS,
  type WardrobeItemDto,
  type WardrobeItemsDto,
  type WardrobeSlot,
} from "@/lib/wardrobe/types";
import { normaliseHex } from "@/lib/validate/character-options";
import { text } from "@/lib/validate/map-item";
import { besidePet, petOps, previewOpsOfLook, type Boxed } from "../portal/pixel-look-preview";
import { apiErrorMessage } from "../copy/api";
import { charactersCopy } from "../copy/characters";

export const canManageCharacters = (tier: Tier | null | undefined): boolean =>
  tier ? atLeastTier(tier, "admin") : false;

export type ListKey = ColourKind | "hairStyles";
export const LIST_KEYS: readonly ListKey[] = [...COLOUR_KINDS, "hairStyles"];
export type OptionRow = ColourDto | HairStyleDto;

export function listOf(options: CharacterOptionsDto, list: ListKey): readonly OptionRow[] {
  return list === "hairStyles" ? options.hairStyles : options.colours[list];
}

export function counts(rows: readonly { hidden: boolean }[]): { visible: number; hidden: number } {
  const hidden = rows.filter((r) => r.hidden).length;
  return { visible: rows.length - hidden, hidden };
}

/** True for the single visible row of a list: hiding it would be refused (`last_option`). */
export function isLastVisible(rows: readonly OptionRow[], id: string): boolean {
  const visible = rows.filter((r) => !r.hidden);
  return visible.length === 1 && visible[0].id === id;
}

export const hiddenToggle = (row: { hidden: boolean }): OptionPatchValue => ({
  hidden: !row.hidden,
});

/** The full id list with `id` moved one place; null when it cannot move that way. Hidden ids stay in the list. */
export function moveId(ids: readonly string[], id: string, delta: -1 | 1): string[] | null {
  const i = ids.indexOf(id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= ids.length) return null;
  const out = [...ids];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

/** A hex as typed (`#` optional, any case, surrounding space) as lowercase `#rrggbb`; null when invalid. */
export function hexInput(raw: string): string | null {
  const s = raw.trim();
  return normaliseHex(s.startsWith("#") ? s : `#${s}`);
}

export type RenamePlan =
  | { kind: "invalid" }
  | { kind: "noop" }
  | { kind: "patch"; body: { name: string } };

export function renamePlan(current: string, raw: string): RenamePlan {
  const name = text(raw, CHARACTER_OPTION_LIMITS.name);
  if (name === null) return { kind: "invalid" };
  return name === current ? { kind: "noop" } : { kind: "patch", body: { name } };
}

export type AddPlan =
  | { kind: "invalid"; field: "name" | "hex" }
  | { kind: "limit" }
  | { kind: "create"; body: ColourCreateValue };

export function addPlan(kind: ColourKind, count: number, rawName: string, rawHex: string): AddPlan {
  if (count >= CHARACTER_OPTION_LIMITS.perList) return { kind: "limit" };
  const name = text(rawName, CHARACTER_OPTION_LIMITS.name);
  if (name === null) return { kind: "invalid", field: "name" };
  const hex = hexInput(rawHex);
  if (hex === null) return { kind: "invalid", field: "hex" };
  return { kind: "create", body: { kind, name, hex } };
}

const lowerOf = (list: ListKey): string =>
  list === "hairStyles" ? charactersCopy.hairStyles.lower : charactersCopy.kindsLower[list];

export function errorMessage(code: string, list: ListKey): string {
  const e = charactersCopy.errors;
  switch (code) {
    case "last_option":
      return e.lastOption(lowerOf(list));
    case "option_name_taken":
      return e.nameTaken(lowerOf(list));
    case "option_limit":
      return e.limit;
    case "invalid_option":
      return e.invalidOption;
    case "invalid_order":
      return e.staleOrder;
    default:
      return apiErrorMessage(code);
  }
}

export type Settled = { kind: "done" } | { kind: "error"; message: string; reload: boolean };

/** `reload` is true when the list the Admin saw is stale (a refused hide or order). */
export function settleOption(
  result: { ok: true } | { ok: false; code: string },
  list: ListKey,
): Settled {
  if (result.ok || result.code === "not_found") return { kind: "done" };
  return {
    kind: "error",
    message: errorMessage(result.code, list),
    reload: result.code === "last_option" || result.code === "invalid_order",
  };
}

export type Selection = Record<ListKey, string | null>;

const firstVisible = (rows: readonly OptionRow[]): OptionRow | null =>
  rows.find((r) => !r.hidden) ?? null;

export function defaultSelection(options: CharacterOptionsDto): Selection {
  const sel = {} as Selection;
  for (const list of LIST_KEYS) sel[list] = firstVisible(listOf(options, list))?.id ?? null;
  return sel;
}

/** The row being renamed. */
export type EditingState = { list: ListKey; id: string; draft: string; error: string | null };
/** The open Add colour form of a kind. */
export type AddingState = {
  kind: ColourKind;
  name: string;
  hex: string;
  nameError: string | null;
  hexError: string | null;
};
/** The last refused write; `rowId` null means the list itself (reorder, add). */
export type OptionError = { list: ListKey; rowId: string | null; message: string };

/** What a write came to: `message` is set when it was refused. */
export type WriteOutcome = { done: boolean; message: string | null };

export type PreviewPart = { name: string; mark: "hidden" | "draft" | null };
export type Draft = { kind: ColourKind; hex: string };

/** The preview draft of an open Add colour form: the normalised hex (typed with or without `#`), or null while invalid. */
export function draftOf(adding: { kind: ColourKind; hex: string } | null): Draft | null {
  const hex = adding ? hexInput(adding.hex) : null;
  return adding && hex ? { kind: adding.kind, hex } : null;
}

/** Runs `work`, then releases the lock, even when it throws. The lock is held until `work` (the reload included) settles. */
export async function holdLock<T>(release: () => void, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } finally {
    release();
  }
}

/** The sample character for the current selection. A valid draft hex overrides its kind. Null when a list has nothing to show. */
export function sampleLook(
  options: CharacterOptionsDto,
  selection: Selection,
  draft: Draft | null,
  item: WardrobeItemDto | null = null,
  version = 0,
): { look: CharacterLook; parts: PreviewPart[]; pet: string | null } | null {
  const pick = (list: ListKey): OptionRow | null => {
    const rows = listOf(options, list);
    return rows.find((r) => r.id === selection[list]) ?? firstVisible(rows);
  };
  const draftHex = draft ? normaliseHex(draft.hex) : null;
  const parts: PreviewPart[] = [];
  const hexOf = (kind: ColourKind): string | null => {
    if (draft && draftHex && draft.kind === kind) {
      parts.push({ name: charactersCopy.preview.draftName, mark: "draft" });
      return draftHex;
    }
    const row = pick(kind) as ColourDto | null;
    if (!row) return null;
    parts.push({ name: row.name, mark: row.hidden ? "hidden" : null });
    return row.hex;
  };
  const skin = hexOf("skin");
  const hair = hexOf("hair");
  const shirt = hexOf("shirt");
  const pants = hexOf("pants");
  const style = pick("hairStyles") as HairStyleDto | null;
  if (!skin || !hair || !shirt || !pants || !style) return null;
  parts.push({ name: style.name, mark: style.hidden ? "hidden" : null });
  const look: CharacterLook = {
    skin,
    hair,
    style: style.styleKey,
    top: { item: null, colour: shirt },
    pants: { item: null, colour: pants },
    face: null,
    headwear: null,
    hand: null,
  };
  if (item && canPreviewItem(item)) {
    parts.push({ name: item.name, mark: item.hidden ? "hidden" : null });
    return {
      look: lookWithItem(look, item, version),
      parts,
      pet:
        item.slot === "pet"
          ? itemKeyPrefix({ id: previewItemKey(item, version), slot: "pet" })
          : null,
    };
  }
  return { look, parts, pet: null };
}

/** The boxed ops of the sample. When the art has no pants layer, it is drawn without pants and `pantsDrawn` is false. */
export function samplePreview(
  manifest: SpriteManifest,
  look: CharacterLook,
  view: AvatarView,
  pet: string | null = null,
): { box: Boxed; pantsDrawn: boolean } | null {
  const beside = (box: Boxed) =>
    besidePet(
      box,
      pet ? petOps(manifest, pet, { anim: "sit", dir: view === "back" ? "n" : "s" }) : null,
    );
  const full = previewOpsOfLook(manifest, look, view);
  if (full) return { box: beside(full), pantsDrawn: look.pants !== null };
  if (!look.pants) return null;
  const box = previewOpsOfLook(manifest, { ...look, pants: null }, view);
  return box ? { box: beside(box), pantsDrawn: false } : null;
}

// Items (wardrobe)

/** An open inline edit of one item row: the name (`field` absent) or the price (draft is the raw text). */
export type ItemEditing = {
  slot: WardrobeSlot;
  id: string;
  draft: string;
  error: string | null;
  field?: "price";
};
/** The last refused item write; `rowId` null means the slot list itself (reorder). */
export type ItemError = { slot: WardrobeSlot; rowId: string | null; message: string };

export const itemsOf = (dto: WardrobeItemsDto, slot: WardrobeSlot): readonly WardrobeItemDto[] =>
  dto.items[slot] ?? [];

/** False for an item the sample cannot draw: headwear without a hair mode, and a pet with neither a built-in key nor a sheet. Uploaded items draw from their sheet. */
export const canPreviewItem = (item: WardrobeItemDto): boolean =>
  item.slot === "pet"
    ? item.builtinKey !== null || item.imageVersion !== null
    : item.slot !== "headwear" || item.hairMode !== null;

/** The frame key segment of an item: its built-in key, else the key of its uploaded sheet at `version`. */
export const previewItemKey = (item: WardrobeItemDto, version = 0): string =>
  item.builtinKey ?? uploadedItemKey(item.id, version);

/** `base` wearing `item` by the recolour rule (OQ-98): the shirt and pants hexes come from `base`. Mirrors the item part of `resolve.ts`. */
export function lookWithItem(
  base: CharacterLook,
  item: WardrobeItemDto,
  version = 0,
): CharacterLook {
  const key = previewItemKey(item, version);
  const shirt = base.top?.colour ?? NO_RECOLOUR;
  const tint = (hex: string) => (item.recolourable ? hex : NO_RECOLOUR);
  switch (item.slot) {
    case "top":
      return { ...base, top: { item: key, colour: tint(shirt) } };
    case "outfit":
      return {
        ...base,
        top: { item: key, colour: tint(shirt) },
        pants: { item: key, colour: tint(base.pants?.colour ?? NO_RECOLOUR) },
      };
    case "headwear":
      return item.hairMode ? { ...base, headwear: { item: key, hairMode: item.hairMode } } : base;
    case "face":
      return { ...base, face: key };
    case "pet":
      return base;
  }
}

export function itemErrorMessage(code: string): string {
  switch (code) {
    case "invalid_option":
      return charactersCopy.errors.invalidOption;
    case "invalid_order":
      return charactersCopy.errors.staleOrder;
    default:
      return apiErrorMessage(code);
  }
}

/** The price twin of `itemErrorMessage`: a refused price names the 1 to 10,000 rule. */
export function priceErrorMessage(code: string): string {
  return code === "invalid_option" ? charactersCopy.row.priceError : itemErrorMessage(code);
}

export type PricePlan =
  | { kind: "invalid" }
  | { kind: "noop" }
  | { kind: "patch"; body: { price: number | null } };

/** Empty clears the price (free); else whole points from `priceMin` to `priceMax`. */
export function pricePlan(current: number | null, raw: string): PricePlan {
  const t = raw.trim();
  let price: number | null = null;
  if (t !== "") {
    if (!/^[0-9]+$/.test(t)) return { kind: "invalid" };
    price = Number(t);
    if (price < WARDROBE_LIMITS.priceMin || price > WARDROBE_LIMITS.priceMax) {
      return { kind: "invalid" };
    }
  }
  return price === current ? { kind: "noop" } : { kind: "patch", body: { price } };
}

/** The row's price as text, so it is never shown by colour alone. */
export const priceText = (price: number | null): string =>
  price === null ? charactersCopy.items.free : charactersCopy.items.priceTag(price);

/** `reload` is true when the list the Admin saw is stale (a refused order). */
export function settleItem(
  result: { ok: true } | { ok: false; code: string },
  messageOf: (code: string) => string = itemErrorMessage,
): Settled {
  if (result.ok || result.code === "not_found") return { kind: "done" };
  return {
    kind: "error",
    message: messageOf(result.code),
    reload: result.code === "invalid_order",
  };
}
