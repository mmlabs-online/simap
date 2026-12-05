import {
  CHARACTER_OPTION_LIMITS,
  COLOUR_KINDS,
  type ColourCreateValue,
  type ColourKind,
  type ColourOrderValue,
  type HairStyleOrderValue,
  type OptionPatchValue,
} from "@/lib/character-options/types";
import { text } from "./map-item";
import { isCanonicalUuid } from "./uuid";

export type OptionResult<T> =
  | { ok: true; value: T }
  | { ok: false; status: 400; code: "invalid_request" }
  | { ok: false; status: 422; code: "invalid_option" | "invalid_order" };

const bad = { ok: false, status: 400, code: "invalid_request" } as const;
const badOption = { ok: false, status: 422, code: "invalid_option" } as const;
const badOrder = { ok: false, status: 422, code: "invalid_order" } as const;

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const isKind = (v: unknown): v is ColourKind =>
  typeof v === "string" && (COLOUR_KINDS as readonly string[]).includes(v);

/** `#rrggbb` (any case, surrounding space allowed) as lowercase; null for anything else (OQ-97). */
export function normaliseHex(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return /^#[0-9a-f]{6}$/i.test(s) ? s.toLowerCase() : null;
}

const onlyKeys = (o: Record<string, unknown>, keys: string[]) =>
  Object.keys(o).every((k) => keys.includes(k));

export function validateColourCreate(body: unknown): OptionResult<ColourCreateValue> {
  if (!isPlainObject(body) || !onlyKeys(body, ["kind", "name", "hex"])) return bad;
  const { kind, name, hex } = body;
  if (!("kind" in body) || !("name" in body) || !("hex" in body)) return bad;
  if (typeof kind !== "string" || typeof name !== "string" || typeof hex !== "string") return bad;
  const n = text(name, CHARACTER_OPTION_LIMITS.name);
  const h = normaliseHex(hex);
  if (!isKind(kind) || n === null || h === null) return badOption;
  return { ok: true, value: { kind, name: n, hex: h } };
}

function patch(body: unknown): OptionResult<OptionPatchValue> {
  if (!isPlainObject(body) || !onlyKeys(body, ["name", "hidden"])) return bad;
  if (Object.keys(body).length === 0) return bad;
  const value: OptionPatchValue = {};
  if ("name" in body) {
    if (typeof body.name !== "string") return bad;
    const n = text(body.name, CHARACTER_OPTION_LIMITS.name);
    if (n === null) return badOption;
    value.name = n;
  }
  if ("hidden" in body) {
    if (typeof body.hidden !== "boolean") return bad;
    value.hidden = body.hidden;
  }
  return { ok: true, value };
}

export const validateOptionPatch = patch;
export const validateColourPatch = patch;
/** VIS-06 states name uniqueness only for colour lists, so hair styles have none. */
export const validateHairStylePatch = patch;

function ids(v: unknown): OptionResult<string[]> {
  if (!Array.isArray(v)) return bad;
  if (
    v.length === 0 ||
    v.length > CHARACTER_OPTION_LIMITS.perList ||
    !v.every(isCanonicalUuid) ||
    new Set(v).size !== v.length
  ) {
    return badOrder;
  }
  return { ok: true, value: v as string[] };
}

export const validateOrderIds = ids;

export function validateColourOrder(body: unknown): OptionResult<ColourOrderValue> {
  if (!isPlainObject(body) || !onlyKeys(body, ["kind", "ids"])) return bad;
  if (!("kind" in body) || !("ids" in body) || typeof body.kind !== "string") return bad;
  if (!Array.isArray(body.ids)) return bad;
  if (!isKind(body.kind)) return badOption;
  const r = ids(body.ids);
  return r.ok ? { ok: true, value: { kind: body.kind, ids: r.value } } : r;
}

export function validateHairStyleOrder(body: unknown): OptionResult<HairStyleOrderValue> {
  if (!isPlainObject(body) || !onlyKeys(body, ["ids"]) || !("ids" in body)) return bad;
  const r = ids(body.ids);
  return r.ok ? { ok: true, value: { ids: r.value } } : r;
}
