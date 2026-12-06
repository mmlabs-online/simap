import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import type { MapItemDto, MapItemPatchValue } from "@/lib/map-items/types";
import type { Direction } from "@/lib/sprites/types";

export type MapItemsResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: string; rooms?: number; cells?: string[] };

const fail = (code: string): { ok: false; code: string } => ({ ok: false, code });

/** The error code, plus the room count a 409 `item_in_use` carries and the cell names a 422 sheet refusal carries. */
async function errorOf(
  res: Response,
): Promise<{ ok: false; code: string; rooms?: number; cells?: string[] }> {
  try {
    const error = (
      (await res.json()) as {
        error?: { code?: unknown; rooms?: unknown; cells?: unknown };
      } | null
    )?.error;
    const code = typeof error?.code === "string" ? error.code : "internal";
    const rooms = error?.rooms;
    const cells = error?.cells;
    return {
      ok: false,
      code,
      ...(typeof rooms === "number" && Number.isInteger(rooms) && rooms >= 0 ? { rooms } : {}),
      ...(Array.isArray(cells) && cells.every((c) => typeof c === "string")
        ? { cells: cells as string[] }
        : {}),
    };
  } catch {
    return fail("internal");
  }
}

/** One call through the bearer `apiFetch`. Resolves to a result and never throws. */
export async function apiCall<T>(
  fetcher: ApiFetch,
  path: string,
  init: RequestInit,
  read: (res: Response) => Promise<MapItemsResult<T>>,
): Promise<MapItemsResult<T>> {
  let res: Response;
  try {
    res = await fetcher(path, init);
  } catch (e) {
    if (e instanceof ApiAccessError) {
      return fail(e.code === "signed_out" ? "unauthenticated" : e.code);
    }
    return fail("unavailable");
  }
  if (!res.ok) return errorOf(res);
  try {
    return await read(res);
  } catch {
    return fail("internal");
  }
}

/** Map item catalog calls through the one bearer `apiFetch`. Every method resolves to a result and never throws. */
export function createMapItemsApi(fetcher: ApiFetch) {
  const call = <T>(
    path: string,
    init: RequestInit,
    read: (res: Response) => Promise<MapItemsResult<T>>,
  ) => apiCall<T>(fetcher, path, init, read);

  const json = (res: Response): Promise<MapItemsResult<MapItemDto>> =>
    res.json().then((value: MapItemDto) => ({ ok: true as const, value }));
  const base = "/api/map-items";

  return {
    list: () =>
      call<MapItemDto[]>(base, { method: "GET" }, async (res) => {
        const items = ((await res.json()) as Record<string, unknown> | null)?.items;
        return Array.isArray(items) ? { ok: true, value: items as MapItemDto[] } : fail("internal");
      }),
    patch: (key: string, value: MapItemPatchValue) =>
      call(
        `${base}/${encodeURIComponent(key)}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(value),
        },
        json,
      ),
    getArtImage: (key: string, dir: Direction) =>
      call<Blob>(
        `${base}/${encodeURIComponent(key)}/art/${dir}/image`,
        { method: "GET" },
        async (res) => {
          const blob = await res.blob();
          return blob.type.startsWith("image/png") ? { ok: true, value: blob } : fail("internal");
        },
      ),
    putArt: (key: string, dir: Direction, sprite: string | null) =>
      call(
        `${base}/${encodeURIComponent(key)}/art/${dir}`,
        {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ sprite }),
        },
        json,
      ),
    putImage: (key: string, dir: Direction, bytes: Uint8Array<ArrayBuffer>) =>
      call(
        `${base}/${encodeURIComponent(key)}/art/${dir}/image`,
        {
          method: "PUT",
          headers: { "content-type": "image/png" },
          body: new Blob([bytes], { type: "image/png" }),
        },
        json,
      ),
    deleteImage: (key: string, dir: Direction) =>
      call<null>(
        `${base}/${encodeURIComponent(key)}/art/${dir}/image`,
        { method: "DELETE" },
        async () => ({ ok: true, value: null }),
      ),
    reset: (key: string) =>
      call(`${base}/${encodeURIComponent(key)}/reset`, { method: "POST" }, json),
  };
}

export type MapItemsApi = ReturnType<typeof createMapItemsApi>;
