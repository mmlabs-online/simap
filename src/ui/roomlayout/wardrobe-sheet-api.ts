import type { ApiFetch } from "@/lib/api/fetch";
import { apiCall, type MapItemsResult } from "../mapItems/map-items-api";

/** The stored sheet of an uploaded wardrobe item, through the bearer `apiFetch`. Shared (any signed-in member), never throws. */
export function createWardrobeSheetApi(fetcher: ApiFetch) {
  return {
    getSheet: (id: string): Promise<MapItemsResult<Blob>> =>
      apiCall<Blob>(
        fetcher,
        `/api/wardrobe-items/${encodeURIComponent(id)}/sheet`,
        { method: "GET" },
        async (res) => {
          const blob = await res.blob();
          return blob.type.startsWith("image/png")
            ? { ok: true, value: blob }
            : { ok: false, code: "internal" };
        },
      ),
  };
}
