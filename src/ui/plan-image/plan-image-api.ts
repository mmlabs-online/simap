import type { ApiFetch } from "@/lib/api/fetch";
import type { PlanImageMeta } from "@/lib/sprites/layout";
import { readPlanImageMeta } from "@/lib/sprites/map-view";
import { PLAN_IMAGE_TYPES, type PlanImageMime } from "@/lib/validate/plan-image";
import { apiCall, type MapItemsResult } from "../mapItems/map-items-api";

const fail = (code: string): { ok: false; code: string } => ({ ok: false, code });

const metaOf = async (res: Response): Promise<MapItemsResult<PlanImageMeta>> => {
  const meta = readPlanImageMeta(await res.json());
  return meta ? { ok: true, value: meta } : fail("internal");
};

/** A room's plan image calls (LAY-08 phase 2, Admin only) through the one bearer `apiFetch`. Every method resolves to a result and never throws. */
export function createPlanImageApi(fetcher: ApiFetch) {
  const path = (roomId: string) => `/api/rooms/${encodeURIComponent(roomId)}/plan-image`;
  const json = { "content-type": "application/json" };
  return {
    get: (roomId: string) =>
      apiCall<Blob>(fetcher, path(roomId), { method: "GET" }, async (res) => {
        const blob = await res.blob();
        return (PLAN_IMAGE_TYPES as readonly string[]).includes(blob.type)
          ? { ok: true, value: blob }
          : fail("internal");
      }),
    /** Uploads or replaces; replace keeps the opacity and bumps the version. */
    put: (roomId: string, bytes: Uint8Array<ArrayBuffer>, mime: PlanImageMime) =>
      apiCall(
        fetcher,
        path(roomId),
        {
          method: "PUT",
          headers: { "content-type": mime },
          body: new Blob([bytes], { type: mime }),
        },
        metaOf,
      ),
    setOpacity: (roomId: string, opacity: number) =>
      apiCall(
        fetcher,
        path(roomId),
        { method: "PATCH", headers: json, body: JSON.stringify({ opacity }) },
        metaOf,
      ),
    remove: (roomId: string) =>
      apiCall<null>(fetcher, path(roomId), { method: "DELETE" }, async () => ({
        ok: true,
        value: null,
      })),
  };
}

export type PlanImageApi = ReturnType<typeof createPlanImageApi>;
