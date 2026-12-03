import { libraryItem } from "@/lib/map-items/library";
import {
  SEAT_SET_LIMITS,
  SEAT_SET_MODES,
  type SeatSetCreateValue,
  type SeatSetMode,
  type SeatSetPatchValue,
  type SeatSetState,
} from "@/lib/seat-sets/types";
import { isMapItemKey, text } from "./map-item";
import type { Validated } from "./room";

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const FIELDS = ["name", "mode", "deskKey", "chairKey", "hidden"];

const isMode = (v: unknown): v is SeatSetMode =>
  typeof v === "string" && (SEAT_SET_MODES as readonly string[]).includes(v);
const isKey = (v: unknown): v is string | null =>
  v === null || (typeof v === "string" && isMapItemKey(v));

/** Shape of the fields present in `body`; `null` names the first bad field. */
function fields(body: Record<string, unknown>): Validated<SeatSetPatchValue> {
  const extra = Object.keys(body).find((k) => !FIELDS.includes(k));
  if (extra !== undefined) return { ok: false, field: extra };
  const value: SeatSetPatchValue = {};
  if ("name" in body) {
    const n = text(body.name, SEAT_SET_LIMITS.name);
    if (n === null) return { ok: false, field: "name" };
    value.name = n;
  }
  if ("mode" in body) {
    if (!isMode(body.mode)) return { ok: false, field: "mode" };
    value.mode = body.mode;
  }
  for (const k of ["deskKey", "chairKey"] as const) {
    if (!(k in body)) continue;
    const v = body[k];
    if (!isKey(v)) return { ok: false, field: k };
    value[k] = v;
  }
  if ("hidden" in body) {
    if (typeof body.hidden !== "boolean") return { ok: false, field: "hidden" };
    value.hidden = body.hidden;
  }
  return { ok: true, value };
}

/** `name` and `mode` required; the rest optional. Unknown keys (incl. `isDefault`) are refused. */
export function validateSeatSetCreate(body: unknown): Validated<SeatSetCreateValue> {
  if (!isPlainObject(body)) return { ok: false, field: "body" };
  const r = fields(body);
  if (!r.ok) return r;
  const { name, mode, deskKey = null, chairKey = null, hidden = false } = r.value;
  if (name === undefined) return { ok: false, field: "name" };
  if (mode === undefined) return { ok: false, field: "mode" };
  return { ok: true, value: { name, mode, deskKey, chairKey, hidden } };
}

/** A non-empty partial. */
export function validateSeatSetPatch(body: unknown): Validated<SeatSetPatchValue> {
  if (!isPlainObject(body) || Object.keys(body).length === 0) return { ok: false, field: "body" };
  return fields(body);
}

/** A library item of the group `role` with the set footprint (desk 2 x 1, chair 1 x 1). */
export function seatSetItemOk(role: "desk" | "chair", key: string): boolean {
  const it = libraryItem(key);
  if (!it || it.group !== role) return false;
  return role === "desk" ? it.w === 2 && it.h === 1 : it.w === 1 && it.h === 1;
}

export type NextSeatSet =
  | { ok: true; value: SeatSetState }
  | { ok: false; code: "seat_set_item_required" | "seat_set_item_invalid" | "not_allowed" };

/** The state after applying `input` to `cur` (null on create), or the 422 refusal. */
export function nextSeatSet(cur: SeatSetState | null, input: SeatSetPatchValue): NextSeatSet {
  const mode = input.mode ?? cur?.mode;
  const name = input.name ?? cur?.name;
  if (mode === undefined || name === undefined)
    return { ok: false, code: "seat_set_item_required" };
  const uses = { deskKey: mode !== "chair", chairKey: mode !== "desk" };
  const keys = { deskKey: null as string | null, chairKey: null as string | null };
  for (const k of ["deskKey", "chairKey"] as const) {
    const sent = input[k];
    if (!uses[k]) {
      if (sent !== undefined && sent !== null) return { ok: false, code: "seat_set_item_invalid" };
      continue;
    }
    keys[k] = sent !== undefined ? sent : (cur?.[k] ?? null);
    if (keys[k] === null) return { ok: false, code: "seat_set_item_required" };
    if (
      keys[k] !== (cur?.[k] ?? null) &&
      !seatSetItemOk(k === "deskKey" ? "desk" : "chair", keys[k]!)
    ) {
      return { ok: false, code: "seat_set_item_invalid" };
    }
  }
  const hidden = input.hidden ?? cur?.hidden ?? false;
  const isDefault = cur?.isDefault ?? false;
  if (isDefault && hidden) return { ok: false, code: "not_allowed" };
  return { ok: true, value: { name, mode, ...keys, hidden, isDefault } };
}

/** True when the change would alter how existing seats draw: mode or desk (D107 6). */
export const mayBreakSeats = (cur: SeatSetState, next: SeatSetState): boolean =>
  cur.mode !== next.mode || cur.deskKey !== next.deskKey;
