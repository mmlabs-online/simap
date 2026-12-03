import { NOTIFICATION_LIMITS } from "@/lib/notifications/types";
import type { NotificationCursor } from "@/lib/notifications/build";
import { isCanonicalUuid } from "@/lib/validate/uuid";

const AT_RE = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/;
const LIMIT_RE = /^[1-9][0-9]?$/;
const MAX_CURSOR = 80;

/** Returns null for anything that is not exactly what `encodeNotificationCursor` produces. */
export function parseNotificationCursor(s: string): NotificationCursor | null {
  if (s.length > MAX_CURSOR) return null;
  const i = s.indexOf("_");
  if (i < 0) return null;
  const at = s.slice(0, i);
  const id = s.slice(i + 1);
  if (!AT_RE.test(at) || Number.isNaN(Date.parse(at))) return null;
  if (!isCanonicalUuid(id)) return null;
  return { at, id };
}

export type NotificationListQuery = { limit: number; before: NotificationCursor | null };
export type NotificationListQueryResult =
  | { ok: true; value: NotificationListQuery }
  | { ok: false; field: "limit" | "before" };

export function validateNotificationListQuery(
  params: URLSearchParams,
): NotificationListQueryResult {
  const limits = params.getAll("limit");
  const befores = params.getAll("before");
  let limit: number = NOTIFICATION_LIMITS.pageDefault;
  if (limits.length > 1) return { ok: false, field: "limit" };
  if (limits[0] !== undefined && limits[0] !== "") {
    if (!LIMIT_RE.test(limits[0])) return { ok: false, field: "limit" };
    limit = Number(limits[0]);
    if (limit > NOTIFICATION_LIMITS.pageMax) return { ok: false, field: "limit" };
  }
  if (befores.length > 1) return { ok: false, field: "before" };
  let before: NotificationCursor | null = null;
  if (befores[0] !== undefined && befores[0] !== "") {
    before = parseNotificationCursor(befores[0]);
    if (!before) return { ok: false, field: "before" };
  }
  return { ok: true, value: { limit, before } };
}
