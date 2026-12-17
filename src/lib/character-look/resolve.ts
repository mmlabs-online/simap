import { fnv1a, avatarFor } from "@/lib/sprites/avatar";
import {
  fromAvatarLook,
  NO_RECOLOUR,
  type CharacterLook,
  type HairMode,
} from "@/lib/sprites/character";
import {
  lookFromChoice,
  parsePixelLook,
  resolveLook,
  type PixelLook,
} from "@/lib/sprites/pixel-look";
import { itemKeyPrefix, uploadedItemKey } from "@/lib/sprites/wardrobe";
import { parseStoredLookV2, v1Refs } from "./refs";
import type { LookOptions, PixelLookV2 } from "./types";

const WHITE = NO_RECOLOUR;

const visible = <T extends { hidden: boolean }>(rows: readonly T[]): T[] =>
  rows.filter((r) => !r.hidden);

/** Today's three styles (the ones a stored index look can name); used as the derived pool while any is visible. */
const DERIVED_STYLE_KEYS = [1, 2, 3];

/** The derived picks (OQ-96): each key from the org's visible rows with the salts of `avatarFor`; any list may be empty. */
function pickDerived(seed: string, opts: LookOptions) {
  const pick = <T>(list: readonly T[], key: string): T | undefined =>
    list.length === 0 ? undefined : list[fnv1a(`${seed}:${key}`) % list.length];
  const styles = visible(opts.hairStyles);
  const preferred = styles.filter((s) => DERIVED_STYLE_KEYS.includes(s.styleKey));
  return {
    skin: pick(visible(opts.colours.skin), "skin"),
    hair: pick(visible(opts.colours.hair), "hair"),
    shirt: pick(visible(opts.colours.shirt), "shirt"),
    style: pick(preferred.length > 0 ? preferred : styles, "style"),
    pants: visible(opts.colours.pants)[0],
  };
}

/** The ids of the rows a member without a stored look draws; null when a required list has no visible row. */
export function derivedRefs(seed: string, opts: LookOptions): PixelLookV2 | null {
  const d = pickDerived(seed, opts);
  if (!d.skin || !d.hair || !d.shirt || !d.style || !d.pants) return null;
  return {
    skin: d.skin.id,
    hair: d.hair.id,
    style: d.style.id,
    shirt: d.shirt.id,
    pants: d.pants.id,
  };
}

function fromRefs(
  refs: Partial<PixelLookV2>,
  opts: LookOptions,
  fallback: CharacterLook,
): CharacterLook {
  const colour = (kind: keyof LookOptions["colours"]) =>
    opts.colours[kind].find((c) => c.id === refs[kind])?.hex;
  const skin = colour("skin") ?? fallback.skin;
  const hair = colour("hair") ?? fallback.hair;
  const shirt = colour("shirt") ?? fallback.top?.colour ?? WHITE;
  const pantsHex = colour("pants");
  const style = opts.hairStyles.find((s) => s.id === refs.style)?.styleKey ?? fallback.style;

  const item = (id: string | undefined, slots: readonly string[]) =>
    id === undefined ? undefined : opts.items.find((i) => i.id === id && slots.includes(i.slot));
  const topItem = item(refs.top, ["top", "outfit"]);
  const keyOf = (i: LookOptions["items"][number] | undefined) =>
    i?.builtinKey ?? (i && i.imageVersion !== null ? uploadedItemKey(i.id, i.imageVersion) : null);
  const topKey = keyOf(topItem);
  const isOutfit = topItem?.slot === "outfit" && topKey !== null;
  const head = item(refs.headwear, ["headwear"]);
  const headKey = keyOf(head);
  const face = item(refs.face, ["face"]);

  return {
    skin,
    hair,
    style,
    top: {
      item: topKey,
      colour: topKey === null || topItem!.recolourable ? shirt : WHITE,
    },
    pants: isOutfit
      ? { item: topKey, colour: topItem!.recolourable ? (pantsHex ?? WHITE) : WHITE }
      : pantsHex
        ? { item: null, colour: pantsHex }
        : null,
    face: keyOf(face),
    headwear: headKey && head?.hairMode ? { item: headKey, hairMode: head.hairMode } : null,
    hand: null,
  };
}

/** What a member without a stored look draws: derived from the visible options, today's look for an unseeded org. */
export function derivedCharacter(seed: string, opts: LookOptions): CharacterLook {
  const base = fromAvatarLook(avatarFor(seed));
  const d = pickDerived(seed, opts);
  if (!d.skin || !d.hair || !d.shirt || !d.style) return base;
  return fromRefs(
    { skin: d.skin.id, hair: d.hair.id, style: d.style.id, shirt: d.shirt.id, pants: d.pants?.id },
    opts,
    base,
  );
}

/** Stored v2 look, else the stored index look, else derived (VIS-06); a malformed value counts as not stored. */
export function characterOfStored(
  stored: { v2: unknown; v1: unknown; seed: string },
  opts: LookOptions,
): CharacterLook {
  const v2 = parseStoredLookV2(stored.v2);
  if (v2) return fromRefs(v2, opts, derivedCharacter(stored.seed, opts));
  const v1: PixelLook | null = parsePixelLook(stored.v1);
  if (!v1) return derivedCharacter(stored.seed, opts);
  const refs = v1Refs(v1, opts);
  return refs
    ? fromRefs(refs, opts, derivedCharacter(stored.seed, opts))
    : fromAvatarLook(lookFromChoice(v1));
}

const HEX = /^#[0-9a-f]{6}$/i;
const ITEM_KEY = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const HAIR_MODES: readonly string[] = ["full", "trim", "hidden"] satisfies HairMode[];
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const onlyKeys = (o: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(o).length === keys.length && keys.every((k) => Object.hasOwn(o, k));
const isHex = (v: unknown): v is string => typeof v === "string" && HEX.test(v);
const isKey = (v: unknown): v is string => typeof v === "string" && ITEM_KEY.test(v);

function layer(v: unknown): { item: string | null; colour: string } | null | undefined {
  if (v === null) return null;
  if (!isObj(v) || !onlyKeys(v, ["item", "colour"])) return undefined;
  if (!(v.item === null || isKey(v.item)) || !isHex(v.colour)) return undefined;
  return { item: v.item, colour: v.colour };
}

/** A pet draw key from the layout answer: `pet.<key>` with the item-key segment rule. */
export function isPetDrawKey(v: unknown): v is string {
  return typeof v === "string" && /^pet\.[a-z0-9][a-z0-9_-]{0,63}$/.test(v);
}

/**
 * The pet frame prefix a stored look draws: `pet.<builtinKey>`, or `pet.u-<id>-<version>` for an uploaded pet (VIS-08
 * phase 2), else null. Hidden rows are drawn: they are worn.
 */
export function petOfStored(v2: unknown, opts: LookOptions): string | null {
  const id = parseStoredLookV2(v2)?.pet;
  if (!id) return null;
  const row = opts.items.find((i) => i.id === id && i.slot === "pet");
  const key =
    row?.builtinKey ??
    (row && row.imageVersion !== null ? uploadedItemKey(row.id, row.imageVersion) : null);
  return key ? itemKeyPrefix({ id: key, slot: "pet" }) : null;
}

/** Wire check of a `CharacterLook` from the layout answer; null for any defect. */
export function parseCharacterLook(v: unknown): CharacterLook | null {
  if (
    !isObj(v) ||
    !onlyKeys(v, ["skin", "hair", "style", "top", "pants", "face", "headwear", "hand"])
  ) {
    return null;
  }
  const { skin, hair, style, face, headwear, hand } = v;
  if (!isHex(skin) || !isHex(hair) || hand !== null) return null;
  if (typeof style !== "number" || !Number.isSafeInteger(style) || style < 1 || style > 99) {
    return null;
  }
  if (!(face === null || isKey(face))) return null;
  const top = layer(v.top);
  const pants = layer(v.pants);
  if (top === undefined || pants === undefined) return null;
  let head: CharacterLook["headwear"] = null;
  if (headwear !== null) {
    if (!isObj(headwear) || !onlyKeys(headwear, ["item", "hairMode"])) return null;
    if (!isKey(headwear.item) || !HAIR_MODES.includes(headwear.hairMode as string)) return null;
    head = { item: headwear.item, hairMode: headwear.hairMode as HairMode };
  }
  return { skin, hair, style, top, pants, face, headwear: head, hand: null };
}

/** A character from the wire (chat, @ list): a valid one is kept, anything else falls back to the seed's. */
export function characterOfWire(v: unknown, seed: string): CharacterLook {
  return parseCharacterLook(v) ?? characterOfView({ look: null }, seed);
}

/** The character a seat view draws: the server's resolved one, else the index look or the seed (older answers). */
export function characterOfView(
  view: { look: unknown; character?: CharacterLook },
  seed: string,
): CharacterLook {
  return view.character ?? fromAvatarLook(resolveLook(view.look, seed));
}
