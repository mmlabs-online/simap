import { lookOptionsOf } from "@/lib/character-look/refs";
import { characterOfStored, derivedRefs, petOfStored } from "@/lib/character-look/resolve";
import {
  LOOK_V2_KEYS,
  type LookOptions,
  type LookV2Key,
  type PixelLookV2,
} from "@/lib/character-look/types";
import type { CharacterOptionsDto, ColourKind } from "@/lib/character-options/types";
import type { CharacterLook } from "@/lib/sprites/character";
import type { WornRef } from "@/lib/sprites/worn-sheets";
import { isUploadSlot, type WardrobeItemsDto } from "@/lib/wardrobe/types";
import { apiErrorMessage } from "../copy/api";
import { portalCopy } from "../copy/portal";
import type { PixelLookResult } from "./pixel-look-api";
import { SHOP_OFF, type ShopState } from "./wardrobe-shop-state";

const copy = portalCopy.profile.character;

export type PixelLookKey = LookV2Key;
export const OPTIONAL_KEYS = ["top", "headwear", "face", "pet"] as const;
const isOptional = (k: PixelLookKey): k is (typeof OPTIONAL_KEYS)[number] =>
  (OPTIONAL_KEYS as readonly string[]).includes(k);

export type PickerNotice = { tone: "status" | "error"; text: string };
export type PickerDtos = { options: CharacterOptionsDto; items: WardrobeItemsDto };
type Load = "loading" | "ready" | "failed";
export type PickerState = {
  memberId: string;
  lookStatus: Load;
  optionsStatus: Load;
  dtos: PickerDtos | null;
  saved: PixelLookV2 | null;
  /** Null until both loads settled (and never set when the options are missing). */
  draft: PixelLookV2 | null;
  busy: "save" | "reset" | null;
  notice: PickerNotice | null;
  /** A save was refused with `not_allowed`: the lists are stale and are loaded again. */
  reloadOptions: boolean;
  /** The points shop (PTS-09): prices, owned items, balance and the unlock confirm. */
  shop: ShopState;
};

/** One choice of a group; `mark` is set on the worn row that is no longer offered. */
export type Offer = {
  id: string;
  name: string;
  hex?: string;
  styleKey?: number;
  slot?: string;
  mark?: "notOffered";
  /** Points on and priced, not owned: shown with its price. */
  price?: number;
  /** A priced item the member has not unlocked and does not wear now: it cannot be chosen. */
  lock?: true;
  /** Unlocked by the member (points on). */
  owned?: true;
};
export type Offered = Record<PixelLookKey, Offer[]>;

/** The uploaded sheets the picker draws: every offered top, outfit, headwear, face and pet with a sheet, worn hidden rows included. */
export function pickerSheetRefs(s: PickerState): WornRef[] {
  if (!s.dtos) return [];
  const list = offered(s.dtos, s.saved, s.shop);
  const rows = (["top", "outfit", "headwear", "face", "pet"] as const).flatMap(
    (k) => s.dtos!.items.items[k],
  );
  const wanted = new Set(
    [...list.top, ...list.headwear, ...list.face, ...list.pet].map((o) => o.id),
  );
  return rows.flatMap((i) =>
    wanted.has(i.id) && i.imageVersion !== null && isUploadSlot(i.slot)
      ? [{ id: i.id, version: i.imageVersion, slot: i.slot }]
      : [],
  );
}

export const optionsOf = (dtos: PickerDtos): LookOptions => lookOptionsOf(dtos.options, dtos.items);

/**
 * What each group lists: the visible rows in display order (items only when they have art: a builtin key or an uploaded sheet), plus the member's worn
 * row of that key when it is hidden or has no art, placed first and marked. `top` lists tops, then outfits.
 * An item the member owns is listed even when hidden. With points on, a priced item carries its price and is locked
 * unless owned or worn now in that key; while the owned list is unknown every priced item is locked.
 */
export function offered(
  dtos: PickerDtos,
  worn: PixelLookV2 | null,
  shop: ShopState = SHOP_OFF,
): Offered {
  const ownedIds = new Set(shop.owned ?? []);
  const place = <T extends { id: string }>(
    key: PixelLookKey,
    all: T[],
    ok: (r: T) => boolean,
    to: (r: T) => Offer,
  ): Offer[] => {
    const list = all.filter(ok).map(to);
    const wornRow = worn?.[key] === undefined ? undefined : all.find((r) => r.id === worn[key]);
    return wornRow && !ok(wornRow)
      ? [{ ...to(wornRow), mark: "notOffered" as const }, ...list]
      : list;
  };
  const colour = (kind: ColourKind) =>
    place(
      kind,
      dtos.options.colours[kind],
      (c) => !c.hidden,
      (c) => ({ id: c.id, name: c.name, hex: c.hex }),
    );
  const item = (
    key: "top" | "headwear" | "face" | "pet",
    slots: readonly ("top" | "outfit" | "headwear" | "face" | "pet")[],
  ) =>
    place(
      key,
      slots.flatMap((s) => dtos.items.items[s]),
      (i) =>
        (!i.hidden || ownedIds.has(i.id)) && (i.builtinKey !== null || i.imageVersion !== null),
      (i) => {
        const offer: Offer = { id: i.id, name: i.name, slot: i.slot };
        if (!shop.on) return offer;
        if (ownedIds.has(i.id)) return { ...offer, owned: true };
        if (i.price === null) return offer;
        return worn?.[key] === i.id
          ? { ...offer, price: i.price }
          : { ...offer, price: i.price, lock: true };
      },
    );
  return {
    skin: colour("skin"),
    hair: colour("hair"),
    style: place(
      "style",
      dtos.options.hairStyles,
      (s) => !s.hidden,
      (s) => ({ id: s.id, name: s.name, styleKey: s.styleKey }),
    ),
    shirt: colour("shirt"),
    pants: colour("pants"),
    top: item("top", ["top", "outfit"]),
    headwear: item("headwear", ["headwear"]),
    face: item("face", ["face"]),
    pet: item("pet", ["pet"]),
  };
}

export const sameRefs = (a: PixelLookV2 | null, b: PixelLookV2 | null) =>
  a === b || (a !== null && b !== null && LOOK_V2_KEYS.every((k) => a[k] === b[k]));

/** The look of a member who never chose, from the org's visible options (the map uses the same function). */
export const derivedOf = (s: PickerState): PixelLookV2 | null =>
  s.dtos ? derivedRefs(s.memberId, optionsOf(s.dtos)) : null;

export const initialPicker = (memberId: string): PickerState => ({
  memberId,
  lookStatus: "loading",
  optionsStatus: "loading",
  dtos: null,
  saved: null,
  draft: null,
  busy: null,
  notice: null,
  reloadOptions: false,
  shop: SHOP_OFF,
});

/** Sets the first draft once both loads have settled; options that cannot give a derived look count as failed. */
function settle(s: PickerState): PickerState {
  if (s.draft !== null || s.lookStatus === "loading" || s.optionsStatus !== "ready") return s;
  const draft = s.saved ?? derivedOf(s);
  return draft ? { ...s, draft } : { ...s, optionsStatus: "failed" };
}

/** The first GET of the own look: a stored look, none stored (derived), or a failure (derived, with a notice). */
export function loaded(s: PickerState, r: PixelLookResult<PixelLookV2 | null>): PickerState {
  if (!r.ok) {
    return settle({
      ...s,
      lookStatus: "failed",
      saved: null,
      notice: { tone: "error", text: copy.loadFailed },
    });
  }
  return settle({ ...s, lookStatus: "ready", saved: r.value });
}

/**
 * The org's lists (first load, Try again, or the reload after `not_allowed`). A failure of the first load leaves no
 * draft; a failed reload keeps the lists. A draft id that is no longer offered goes back to the derived value
 * (required key) or to none (optional key).
 */
export function optionsLoaded(s: PickerState, r: PixelLookResult<PickerDtos>): PickerState {
  if (!r.ok) {
    return s.dtos
      ? { ...s, reloadOptions: false }
      : { ...s, optionsStatus: "failed", reloadOptions: false };
  }
  let next: PickerState = {
    ...s,
    dtos: r.value,
    optionsStatus: "ready",
    reloadOptions: false,
  };
  next = reconcileDraft(next);
  return settle(next);
}

/** A draft id that is no longer offered, or is locked, goes back to the derived value (required key) or to none. */
function reconcileDraft(s: PickerState): PickerState {
  if (s.draft === null || s.dtos === null) return s;
  const lists = offered(s.dtos, s.saved, s.shop);
  const derived = derivedOf(s);
  const draft: PixelLookV2 = { ...s.draft };
  for (const key of LOOK_V2_KEYS) {
    const id = draft[key];
    if (id === undefined || lists[key].some((o) => o.id === id && !o.lock)) continue;
    if (isOptional(key)) delete draft[key];
    else if (derived) draft[key] = derived[key]!;
  }
  return sameRefs(draft, s.draft) ? s : { ...s, draft };
}

/** Sets the shop state; a draft id that became locked is dropped (worn ids are never locked). */
export const withShop = (s: PickerState, shop: ShopState): PickerState =>
  reconcileDraft({ ...s, shop });

/** Try again after an options failure. */
export const retryOptions = (s: PickerState): PickerState =>
  s.optionsStatus === "failed" ? { ...s, optionsStatus: "loading", reloadOptions: false } : s;

export const needsOptionsReload = (s: PickerState) => s.reloadOptions;

export const isLoading = (s: PickerState) =>
  s.lookStatus === "loading" || s.optionsStatus === "loading";

/** Sets one key to an offered id (or clears an optional key with null); ignores anything else, and any call while a request runs. */
export function choose(s: PickerState, key: PixelLookKey, id: string | null): PickerState {
  if (s.busy !== null || s.draft === null || s.dtos === null) return s;
  const draft: PixelLookV2 = { ...s.draft };
  if (id === null) {
    if (!isOptional(key)) return s;
    delete draft[key];
  } else {
    if (!offered(s.dtos, s.saved, s.shop)[key].some((o) => o.id === id && !o.lock)) return s;
    draft[key] = id;
  }
  return { ...s, draft, notice: null };
}

/** Picks an item by id into the key whose offered list holds it; refuses a locked or unknown id and any call while busy. */
export function chooseOffered(s: PickerState, id: string): PickerState {
  if (s.dtos === null) return s;
  const list = offered(s.dtos, s.saved, s.shop);
  const key = (Object.keys(list) as PixelLookKey[]).find((k) => list[k].some((o) => o.id === id));
  return key === undefined ? s : choose(s, key, id);
}

export const startBusy = (s: PickerState, busy: "save" | "reset"): PickerState => ({
  ...s,
  busy,
  notice: null,
});

export function pickerErrorMessage(code: string): string {
  if (code === "invalid_look" || code === "invalid_request") return copy.errors.invalidLook;
  if (code === "not_allowed") return copy.errors.notOffered;
  if (code === "item_locked") return copy.errors.itemLocked;
  if (code === "unavailable") return copy.errors.retry;
  return apiErrorMessage(code);
}

const failed = (s: PickerState, code: string): PickerState => ({
  ...s,
  busy: null,
  reloadOptions: code === "not_allowed" || code === "item_locked" ? true : s.reloadOptions,
  notice: { tone: "error", text: pickerErrorMessage(code) },
});

export function afterSave(s: PickerState, r: PixelLookResult<PixelLookV2>): PickerState {
  if (!r.ok) return failed(s, r.code);
  return { ...s, busy: null, saved: r.value, draft: r.value, notice: null };
}

export function afterReset(s: PickerState, r: PixelLookResult<null>): PickerState {
  if (!r.ok) return failed(s, r.code);
  return { ...s, busy: null, saved: null, draft: derivedOf(s) ?? s.draft, notice: null };
}

/** The draft as a character, for the preview; null until it is ready. */
export function pickerLook(
  s: PickerState,
  draft: PixelLookV2 | null = s.draft,
): CharacterLook | null {
  if (!draft || !s.dtos) return null;
  return characterOfStored({ v2: draft, v1: null, seed: s.memberId }, optionsOf(s.dtos));
}

/** The character the draft would be with one key set to `id` (null clears an optional key), for the choice cards. */
export function pickerLookWith(
  s: PickerState,
  key: PixelLookKey,
  id: string | null,
): CharacterLook | null {
  if (!s.draft) return null;
  const draft: PixelLookV2 = { ...s.draft };
  if (id === null) delete draft[key];
  else draft[key] = id;
  return pickerLook(s, draft);
}

/** The pet a draft shows beside the character: its draw key and name; null for no pet or a pet without art. */
export type PickerPet = { key: string; name: string };

export function pickerPet(s: PickerState, draft: PixelLookV2 | null = s.draft): PickerPet | null {
  if (!draft || !s.dtos) return null;
  const key = petOfStored(draft, optionsOf(s.dtos));
  const row = s.dtos.items.items.pet.find((i) => i.id === draft.pet);
  return key && row ? { key, name: row.name } : null;
}

/** The pet the draft would show with the pet set to `id` (null = no pet), for the choice cards. */
export function pickerPetWith(s: PickerState, id: string | null): PickerPet | null {
  if (!s.draft) return null;
  const draft: PixelLookV2 = { ...s.draft };
  if (id === null) delete draft.pet;
  else draft.pet = id;
  return pickerPet(s, draft);
}

const base = (s: PickerState) => s.saved ?? derivedOf(s);

/** The draft differs from what is stored, or from the derived look when nothing is stored. */
export const lookDirty = (s: PickerState) => s.draft !== null && !sameRefs(s.draft, base(s));

/** What the footer Save must send: nothing, a PUT, or a DELETE (a stored look and a derived draft). */
export function lookSaveAction(s: PickerState): "save" | "reset" | null {
  if (!lookDirty(s)) return null;
  return s.saved !== null && sameRefs(s.draft, derivedOf(s)) ? "reset" : "save";
}

/** Reset is a draft action: the draft goes back to the derived look, nothing is sent until Save. */
export const resetDraft = (s: PickerState): PickerState => {
  const derived = derivedOf(s);
  return s.busy !== null || !derived ? s : { ...s, draft: derived, notice: null };
};

/** Cancel: the draft goes back to the stored look (or the derived one). */
export const discard = (s: PickerState): PickerState =>
  s.busy !== null || s.draft === null ? s : { ...s, draft: base(s) ?? s.draft, notice: null };

export const isDerived = (s: PickerState) =>
  s.saved === null && s.draft !== null && sameRefs(s.draft, derivedOf(s));

export const canReset = (s: PickerState) =>
  s.busy === null && s.draft !== null && !isLoading(s) && !sameRefs(s.draft, derivedOf(s));
