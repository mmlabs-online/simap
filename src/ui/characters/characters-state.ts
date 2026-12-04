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
import { atLeastTier, type Tier } from "@/lib/tier";
import { normaliseHex } from "@/lib/validate/character-options";
import { text } from "@/lib/validate/map-item";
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

export function counts(rows: readonly OptionRow[]): { visible: number; hidden: number } {
  const hidden = rows.filter((r) => r.hidden).length;
  return { visible: rows.length - hidden, hidden };
}

/** True for the single visible row of a list: hiding it would be refused (`last_option`). */
export function isLastVisible(rows: readonly OptionRow[], id: string): boolean {
  const visible = rows.filter((r) => !r.hidden);
  return visible.length === 1 && visible[0].id === id;
}

export const hiddenToggle = (row: OptionRow): OptionPatchValue => ({ hidden: !row.hidden });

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
