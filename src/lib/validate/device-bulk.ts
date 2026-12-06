import { BULK_MAX_IDS } from "@/lib/devices/bulk";
import type { AssignValue } from "@/lib/devices/types";
import type { HandoffStartValue } from "@/lib/devices/types";
import { validateAssign, validateHandoffStart, validatePlacementPut } from "./device";
import { isCanonicalUuid } from "./uuid";

export type BulkIdsResult =
  | { ok: true; value: string[] }
  | { ok: false; code: "invalid_request" | "bulk_empty" | "bulk_too_many"; field: string };

export type BulkAssignResult =
  | { ok: true; value: { ids: string[]; assign: AssignValue } }
  | { ok: false; code: "invalid_request" | "bulk_empty" | "bulk_too_many"; field: string };

type BulkFail = {
  ok: false;
  code: "invalid_request" | "bulk_empty" | "bulk_too_many";
  field: string;
};

export type BulkReturnResult =
  | { ok: true; value: { ids: string[]; note: string | null } }
  | BulkFail;

export type BulkTransferResult =
  | { ok: true; value: { ids: string[]; toMemberId: string; note: string | null } }
  | BulkFail;

export type BulkPlaceResult =
  | {
      ok: true;
      value: { ids: string[]; placement: { seatId: string | null; role: "primary" | "secondary" } };
    }
  | BulkFail;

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

/** SIM-134 holder bulk return: `{ ids, note? }`; the note follows DEV-09. */
export function validateBulkReturn(body: unknown, today: string): BulkReturnResult {
  if (!isPlainObject(body)) return bad("body");
  const { ids: rawIds, ...rest } = body;
  const list = ids(rawIds);
  if (!list.ok) return list;
  if ("kind" in rest) return bad("kind");
  const h = validateHandoffStart({ ...rest, kind: "return" }, today);
  if (!h.ok) return bad(h.field);
  const v = h.value as Extract<HandoffStartValue, { kind: "return" }>;
  return { ok: true, value: { ids: list.value, note: v.note } };
}

/** SIM-134 holder bulk transfer: `{ ids, toMemberId, note? }`; the recipient and note follow DEV-08. */
export function validateBulkTransfer(body: unknown, today: string): BulkTransferResult {
  if (!isPlainObject(body)) return bad("body");
  const { ids: rawIds, ...rest } = body;
  const list = ids(rawIds);
  if (!list.ok) return list;
  if ("kind" in rest) return bad("kind");
  const h = validateHandoffStart({ ...rest, kind: "transfer" }, today);
  if (!h.ok) return bad(h.field);
  const v = h.value as Extract<HandoffStartValue, { kind: "transfer" }>;
  return { ok: true, value: { ids: list.value, toMemberId: v.toMemberId, note: v.note } };
}

/** SIM-134 holder bulk placement: `{ ids, seatId, role? }`; seat and role follow DEV-03 to DEV-05. */
export function validateBulkPlace(body: unknown): BulkPlaceResult {
  if (!isPlainObject(body)) return bad("body");
  const { ids: rawIds, ...rest } = body;
  const list = ids(rawIds);
  if (!list.ok) return list;
  if ("expectedSeatId" in rest) return bad("expectedSeatId");
  const p = validatePlacementPut({ ...rest, expectedSeatId: null });
  if (!p.ok) return bad(p.field);
  return {
    ok: true,
    value: { ids: list.value, placement: { seatId: p.value.seatId, role: p.value.role } },
  };
}
