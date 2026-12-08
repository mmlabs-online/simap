import type { ApiFetch } from "@/lib/api/fetch";
import type { Direction } from "@/lib/sprites/types";
import type {
  SeatSetArtRole,
  SeatSetCreateValue,
  SeatSetDto,
  SeatSetPatchValue,
} from "@/lib/seat-sets/types";
import { apiCall, type MapItemsResult } from "./map-items-api";

export type SeatSetsResult<T> = MapItemsResult<T>;

const base = "/api/seat-sets";
const artPath = (id: string, role: SeatSetArtRole, dir: Direction) =>
  `${base}/${encodeURIComponent(id)}/art/${role}/${dir}/image`;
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
    getArtImage: (id: string, role: SeatSetArtRole, dir: Direction) =>
      apiCall<Blob>(fetcher, artPath(id, role, dir), { method: "GET" }, async (res) => {
        const blob = await res.blob();
        return blob.type.startsWith("image/png")
          ? { ok: true, value: blob }
          : { ok: false, code: "internal" };
      }),
    putImage: (id: string, role: SeatSetArtRole, dir: Direction, bytes: Uint8Array<ArrayBuffer>) =>
      apiCall(
        fetcher,
        artPath(id, role, dir),
        {
          method: "PUT",
          headers: { "content-type": "image/png" },
          body: new Blob([bytes], { type: "image/png" }),
        },
        json,
      ),
    deleteImage: (id: string, role: SeatSetArtRole, dir: Direction) =>
      apiCall<null>(fetcher, artPath(id, role, dir), { method: "DELETE" }, async () => ({
        ok: true,
        value: null,
      })),
  };
}

export type SeatSetsApi = ReturnType<typeof createSeatSetsApi>;
