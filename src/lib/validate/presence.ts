import { isPresenceStatus, type PresenceStatus } from "@/lib/presence/status";
import type { Validated } from "./room";
import { isCanonicalUuid } from "./uuid";

const only = (body: unknown, key: string): Validated<string> => {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, field: "body" };
  }
  const o = body as Record<string, unknown>;
  const extra = Object.keys(o).find((k) => k !== key);
  if (extra !== undefined) return { ok: false, field: extra };
  const v = o[key];
  if (!isCanonicalUuid(v)) return { ok: false, field: key };
  return { ok: true, value: v };
};

/** PRE-03: `{ roomId }` only; the client never sends a time. */
export const validateCheckIn = (body: unknown): Validated<{ roomId: string }> => {
  const r = only(body, "roomId");
  return r.ok ? { ok: true, value: { roomId: r.value } } : r;
};

export const validateMove = (body: unknown): Validated<{ seatId: string }> => {
  const r = only(body, "seatId");
  return r.ok ? { ok: true, value: { seatId: r.value } } : r;
};

/** PRE-16 *Move room*: `{ roomId }` only. */
export const validateMoveRoom = (body: unknown): Validated<{ roomId: string }> => {
  const r = only(body, "roomId");
  return r.ok ? { ok: true, value: { roomId: r.value } } : r;
};

/** PRE-10: `{ status: <key> | null }` only. Shape errors -> field `body`; a value outside the list -> field `status` (422). */
export const validateStatus = (body: unknown): Validated<{ status: PresenceStatus | null }> => {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, field: "body" };
  }
  const o = body as Record<string, unknown>;
  const keys = Object.keys(o);
  if (keys.length !== 1 || keys[0] !== "status") return { ok: false, field: "body" };
  const v = o.status;
  if (v === null) return { ok: true, value: { status: null } };
  if (!isPresenceStatus(v)) return { ok: false, field: "status" };
  return { ok: true, value: { status: v } };
};
