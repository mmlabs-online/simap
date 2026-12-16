import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import type { SeatHistoryDto, SeatHistoryRange } from "@/lib/dashboard/seat-history";
import { errorCode, type DashboardResult } from "./dashboard-api";

const SEAT_HISTORY_PATH = "/api/dashboard/seat-history";

const fail = (code: string): { ok: false; code: string } => ({ ok: false, code });

export type SeatHistoryQuery = { range: SeatHistoryRange; roomId: string | null };

/** Seat-history call through the one bearer `apiFetch`. Resolves to a result and never throws. */
export function createSeatHistoryApi(fetcher: ApiFetch) {
  return {
    async get({ range, roomId }: SeatHistoryQuery): Promise<DashboardResult<SeatHistoryDto>> {
      const q = new URLSearchParams({ range: String(range) });
      if (roomId) q.set("room", roomId);
      let res: Response;
      try {
        res = await fetcher(`${SEAT_HISTORY_PATH}?${q}`, { method: "GET" });
      } catch (e) {
        if (e instanceof ApiAccessError) {
          return fail(e.code === "signed_out" ? "unauthenticated" : e.code);
        }
        return fail("unavailable");
      }
      if (!res.ok) return fail(await errorCode(res));
      try {
        const body = (await res.json()) as Partial<SeatHistoryDto> | null;
        return Array.isArray(body?.days) &&
          body.days.length === body.range &&
          typeof body.scope === "object" &&
          body.scope !== null
          ? { ok: true, value: body as SeatHistoryDto }
          : fail("internal");
      } catch {
        return fail("internal");
      }
    },
  };
}

export type SeatHistoryApi = ReturnType<typeof createSeatHistoryApi>;
