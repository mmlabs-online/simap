import type { ApiFetch } from "@/lib/api/fetch";
import type { SeatSetCreateValue, SeatSetDto, SeatSetPatchValue } from "@/lib/seat-sets/types";
import { apiCall, type MapItemsResult } from "./map-items-api";

export type SeatSetsResult<T> = MapItemsResult<T>;

const base = "/api/seat-sets";
const JSON_HEADERS = { "content-type": "application/json" };
const json = (res: Response): Promise<SeatSetsResult<SeatSetDto>> =>
  res.json().then((value: SeatSetDto) => ({ ok: true as const, value }));

/** Seat set calls through the one bearer `apiFetch`. Every method resolves to a result and never throws. */
export function createSeatSetsApi(fetcher: ApiFetch) {
  return {
    list: () =>
      apiCall<SeatSetDto[]>(fetcher, base, { method: "GET" }, async (res) => {
        const sets = ((await res.json()) as Record<string, unknown> | null)?.sets;
        return Array.isArray(sets)
          ? { ok: true, value: sets as SeatSetDto[] }
          : { ok: false, code: "internal" };
      }),
    create: (body: SeatSetCreateValue) =>
      apiCall(
        fetcher,
        base,
        { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) },
        json,
      ),
    patch: (id: string, body: SeatSetPatchValue) =>
      apiCall(
        fetcher,
        `${base}/${encodeURIComponent(id)}`,
        { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify(body) },
        json,
      ),
  };
}

export type SeatSetsApi = ReturnType<typeof createSeatSetsApi>;
