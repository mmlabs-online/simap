import { isCanonicalUuid } from "./uuid";

export type UnreadSummaryQueryResult =
  | { ok: true; value: { excludeRoom: string | null } }
  | { ok: false; field: "excludeRoom" };

/** `excludeRoom` of GET /api/me/unread-summary: absent = null; otherwise one lowercase canonical UUID. */
export function parseUnreadSummaryQuery(params: URLSearchParams): UnreadSummaryQueryResult {
  const all = params.getAll("excludeRoom");
  if (all.length === 0) return { ok: true, value: { excludeRoom: null } };
  if (all.length > 1 || !isCanonicalUuid(all[0])) return { ok: false, field: "excludeRoom" };
  return { ok: true, value: { excludeRoom: all[0] } };
}
