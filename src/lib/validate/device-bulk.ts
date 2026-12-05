import { BULK_MAX_IDS } from "@/lib/devices/bulk";
import type { AssignValue } from "@/lib/devices/types";
import { validateAssign } from "./device";
import { isCanonicalUuid } from "./uuid";

export type BulkIdsResult =
  | { ok: true; value: string[] }
  | { ok: false; code: "invalid_request" | "bulk_empty" | "bulk_too_many"; field: string };

export type BulkAssignResult =
  | { ok: true; value: { ids: string[]; assign: AssignValue } }
  | { ok: false; code: "invalid_request" | "bulk_empty" | "bulk_too_many"; field: string };

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const bad = (field: string) => ({ ok: false as const, code: "invalid_request" as const, field });

function ids(raw: unknown): BulkIdsResult {
  if (!Array.isArray(raw)) return bad("ids");
  // counted before dedupe
  if (raw.length === 0) return { ok: false, code: "bulk_empty", field: "ids" };
  if (raw.length > BULK_MAX_IDS) return { ok: false, code: "bulk_too_many", field: "ids" };
  const seen = new Set<string>();
  for (const id of raw) {
    if (!isCanonicalUuid(id)) return bad("ids");
    seen.add(id);
  }
  return { ok: true, value: [...seen] };
}

/** DEV-14: `{ ids }` for take back, delete and export. Unique ids in first-seen order. */
export function validateBulkIds(body: unknown): BulkIdsResult {
  if (!isPlainObject(body)) return bad("body");
  const extra = Object.keys(body).find((k) => k !== "ids");
  if (extra !== undefined) return bad(extra);
  return ids(body.ids);
}

/** DEV-14 assign: `{ ids, memberId, note?, expiresOn? }`; the assignment fields follow DEV-07. */
export function validateBulkAssign(body: unknown, today: string): BulkAssignResult {
  if (!isPlainObject(body)) return bad("body");
  const { ids: rawIds, ...rest } = body;
  const list = ids(rawIds);
  if (!list.ok) return list;
  const a = validateAssign(rest, today);
  if (!a.ok) return bad(a.field);
  return { ok: true, value: { ids: list.value, assign: a.value } };
}
