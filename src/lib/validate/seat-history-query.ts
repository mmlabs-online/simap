import { SEAT_HISTORY_RANGES, type SeatHistoryRange } from "@/lib/dashboard/seat-history";
import { isCanonicalUuid } from "@/lib/validate/uuid";

export type SeatHistoryQuery = { range: SeatHistoryRange; roomId?: string };
export type SeatHistoryQueryResult =
  | { ok: true; value: SeatHistoryQuery }
  | { ok: false; field: string };

export function parseSeatHistoryQuery(params: URLSearchParams): SeatHistoryQueryResult {
  /** undefined = absent (or blank); "dup" = repeated param. */
  const get = (k: string): string | undefined | "dup" => {
    const all = params.getAll(k);
    if (all.length > 1) return "dup";
    return all[0] === "" ? undefined : all[0];
  };
  const range = get("range");
  const found = SEAT_HISTORY_RANGES.find((r) => String(r) === range);
  if (found === undefined) return { ok: false, field: "range" };

  const room = get("room");
  if (room === "dup" || (room !== undefined && !isCanonicalUuid(room))) {
    return { ok: false, field: "room" };
  }
  return {
    ok: true,
    value: room === undefined ? { range: found } : { range: found, roomId: room },
  };
}
