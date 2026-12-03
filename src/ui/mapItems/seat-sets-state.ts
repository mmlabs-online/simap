import type { MapItemDto } from "@/lib/map-items/types";
import {
  SEAT_SET_LIMITS,
  type SeatSetCreateValue,
  type SeatSetDto,
  type SeatSetMode,
  type SeatSetPatchValue,
} from "@/lib/seat-sets/types";
import { text } from "@/lib/validate/map-item";
import { seatSetItemOk } from "@/lib/validate/seat-sets";
import { apiErrorMessage } from "../copy/api";
import { mapItemsCopy } from "../copy/mapItems";
import type { SeatSetsResult } from "./seat-sets-api";

const copy = mapItemsCopy.seatSets;

export const usesDesk = (mode: SeatSetMode): boolean => mode !== "chair";
export const usesChair = (mode: SeatSetMode): boolean => mode !== "desk";

export type SeatSetOption = { key: string; label: string };

const byName = (a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base" });
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Catalog items a set may use as desk or chair (library group and size), plus the current key. */
export function seatSetOptions(
  items: readonly MapItemDto[],
  role: "desk" | "chair",
  current: string | null,
): SeatSetOption[] {
  const out = items
    .filter((i) => seatSetItemOk(role, i.builtinKey))
    .sort((a, b) => byName(a.name, b.name) || cmp(a.builtinKey, b.builtinKey))
    .map((i) => ({
      key: i.builtinKey,
      label: i.hidden ? `${i.name}${copy.hiddenSuffix}` : i.name,
    }));
  if (current !== null && !out.some((o) => o.key === current)) {
    out.push({ key: current, label: items.find((i) => i.builtinKey === current)?.name ?? current });
  }
  return out;
}

/** The catalog name of `key`, the key itself when unknown, "—" for none. */
export function itemLabel(items: readonly MapItemDto[], key: string | null): string {
  if (key === null) return copy.none;
  return items.find((i) => i.builtinKey === key)?.name ?? key;
}

/** `""` means no item chosen. */
export type SeatSetForm = { name: string; mode: SeatSetMode; deskKey: string; chairKey: string };

export function newSeatSetForm(
  sets: readonly SeatSetDto[],
  items: readonly MapItemDto[],
): SeatSetForm {
  const def = sets.find((s) => s.isDefault);
  return {
    name: "",
    mode: "desk_chair",
    deskKey: def?.deskKey ?? seatSetOptions(items, "desk", null)[0]?.key ?? "",
    chairKey: def?.chairKey ?? seatSetOptions(items, "chair", null)[0]?.key ?? "",
  };
}

export const formFromSet = (set: SeatSetDto): SeatSetForm => ({
  name: set.name,
  mode: set.mode,
  deskKey: set.deskKey ?? "",
  chairKey: set.chairKey ?? "",
});

/** Changes only the mode; the value of a field the mode hides stays in the form. */
export const withMode = (form: SeatSetForm, mode: SeatSetMode): SeatSetForm => ({ ...form, mode });

export type SubmitPlan =
  | { kind: "invalid"; field: "name" | "deskKey" | "chairKey"; message: string }
  | { kind: "noop" }
  | { kind: "create"; body: SeatSetCreateValue }
  | { kind: "patch"; id: string; body: SeatSetPatchValue };

/** Validates the form like the server does and builds the request. A patch carries only changed fields. */
export function submitPlan(set: SeatSetDto | null, form: SeatSetForm): SubmitPlan {
  const name = text(form.name, SEAT_SET_LIMITS.name);
  if (name === null) return { kind: "invalid", field: "name", message: copy.fieldErrors.name };
  if (usesDesk(form.mode) && form.deskKey === "") {
    return { kind: "invalid", field: "deskKey", message: copy.fieldErrors.desk };
  }
  if (usesChair(form.mode) && form.chairKey === "") {
    return { kind: "invalid", field: "chairKey", message: copy.fieldErrors.chair };
  }
  if (!set) {
    return {
      kind: "create",
      body: {
        name,
        mode: form.mode,
        deskKey: usesDesk(form.mode) ? form.deskKey : null,
        chairKey: usesChair(form.mode) ? form.chairKey : null,
        hidden: false,
      },
    };
  }
  const body: SeatSetPatchValue = {};
  if (name !== set.name) body.name = name;
  if (form.mode !== set.mode) body.mode = form.mode;
  if (usesDesk(form.mode) && form.deskKey !== set.deskKey) body.deskKey = form.deskKey;
  if (usesChair(form.mode) && form.chairKey !== set.chairKey) body.chairKey = form.chairKey;
  return Object.keys(body).length === 0 ? { kind: "noop" } : { kind: "patch", id: set.id, body };
}

/** The inline message of a failed seat set call. `item_in_use` is the set text, never the item-size one. */
export function seatSetErrorMessage(code: string, rooms?: number): string {
  if (code === "item_in_use") {
    return rooms !== undefined ? copy.errors.inUse(rooms) : copy.errors.inUseNoCount;
  }
  if (code === "not_allowed") return copy.errors.defaultHidden;
  return apiErrorMessage(code);
}

export type SeatSetSettled = { kind: "done" } | { kind: "error"; message: string };

/** After a save: done (a set that is already gone counts, the list reloads), or the inline message. */
export function settleSeatSet(result: SeatSetsResult<unknown>): SeatSetSettled {
  if (result.ok || result.code === "not_found") return { kind: "done" };
  return { kind: "error", message: seatSetErrorMessage(result.code, result.rooms) };
}

/** The patch a Hide or Show click sends; `null` for the default set, which cannot be hidden. */
export function hiddenToggle(set: SeatSetDto): { hidden: boolean } | null {
  return set.isDefault ? null : { hidden: !set.hidden };
}
