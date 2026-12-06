import { lookOptionsOf } from "@/lib/character-look/refs";
import { characterOfStored, derivedRefs } from "@/lib/character-look/resolve";
import {
  LOOK_V2_KEYS,
  type LookOptions,
  type LookV2Key,
  type PixelLookV2,
} from "@/lib/character-look/types";
import type { CharacterOptionsDto, ColourKind } from "@/lib/character-options/types";
import type { CharacterLook } from "@/lib/sprites/character";
import type { WornRef } from "@/lib/sprites/worn-sheets";
import type { WardrobeItemsDto } from "@/lib/wardrobe/types";
import { apiErrorMessage } from "../copy/api";
import { portalCopy } from "../copy/portal";
import type { PixelLookResult } from "./pixel-look-api";

const copy = portalCopy.profile.character;

export type PixelLookKey = LookV2Key;
export const OPTIONAL_KEYS = ["top", "headwear", "face"] as const;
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
};

/** One choice of a group; `mark` is set on the worn row that is no longer offered. */
export type Offer = {
  id: string;
  name: string;
  hex?: string;
  styleKey?: number;
  slot?: string;
  mark?: "notOffered";
};
export type Offered = Record<PixelLookKey, Offer[]>;

/** The uploaded sheets the picker draws: every offered top, outfit, headwear and face with a sheet, worn hidden rows included. */
export function pickerSheetRefs(s: PickerState): WornRef[] {
  if (!s.dtos) return [];
  const list = offered(s.dtos, s.saved);
  const rows = (["top", "outfit", "headwear", "face"] as const).flatMap(
    (k) => s.dtos!.items.items[k],
  );
  const wanted = new Set([...list.top, ...list.headwear, ...list.face].map((o) => o.id));
  return rows.flatMap((i) =>
    wanted.has(i.id) && i.imageVersion !== null
      ? [{ id: i.id, version: i.imageVersion, slot: i.slot }]
      : [],
  );
}

export const optionsOf = (dtos: PickerDtos): LookOptions => lookOptionsOf(dtos.options, dtos.items);

/**
 * What each group lists: the visible rows in display order (items only when they have art: a builtin key or an uploaded sheet), plus the member's worn
 * row of that key when it is hidden or has no art, placed first and marked. `top` lists tops, then outfits.
 */
export function offered(dtos: PickerDtos, worn: PixelLookV2 | null): Offered {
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
    key: "top" | "headwear" | "face",
    slots: readonly ("top" | "outfit" | "headwear" | "face")[],
  ) =>
    place(
      key,
      slots.flatMap((s) => dtos.items.items[s]),
      (i) => !i.hidden && (i.builtinKey !== null || i.imageVersion !== null),
      (i) => ({ id: i.id, name: i.name, slot: i.slot }),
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
  if (s.draft !== null) {
    const lists = offered(r.value, s.saved);
    const derived = derivedOf(next);
    const draft: PixelLookV2 = { ...s.draft };
    for (const key of LOOK_V2_KEYS) {
      const id = draft[key];
      if (id === undefined || lists[key].some((o) => o.id === id)) continue;
      if (isOptional(key)) delete draft[key];
      else if (derived) draft[key] = derived[key]!;
    }
    next = { ...next, draft };
  }
  return settle(next);
}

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
    if (!offered(s.dtos, s.saved)[key].some((o) => o.id === id)) return s;
    draft[key] = id;
  }
  return { ...s, draft, notice: null };
}

export const startBusy = (s: PickerState, busy: "save" | "reset"): PickerState => ({
  ...s,
  busy,
  notice: null,
});

export function pickerErrorMessage(code: string): string {
  if (code === "invalid_look" || code === "invalid_request") return copy.errors.invalidLook;
  if (code === "not_allowed") return copy.errors.notOffered;
  if (code === "unavailable") return copy.errors.retry;
  return apiErrorMessage(code);
}

const failed = (s: PickerState, code: string): PickerState => ({
  ...s,
  busy: null,
  reloadOptions: code === "not_allowed" ? true : s.reloadOptions,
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
