import { parseStoredLookV2 } from "@/lib/character-look/refs";
import type { PixelLookV2 } from "@/lib/character-look/types";
import type { CharacterOptionsDto } from "@/lib/character-options/types";
import { parsePixelLook, type PixelLook } from "@/lib/sprites/pixel-look";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { WARDROBE_SLOTS, type WardrobeItemsDto } from "@/lib/wardrobe/types";

export type PixelLookResult<T> = { ok: true; value: T } | { ok: false; code: string };

const fail = (code: string): { ok: false; code: string } => ({ ok: false, code });

async function errorCode(res: Response): Promise<string> {
  try {
    const code = ((await res.json()) as { error?: { code?: unknown } } | null)?.error?.code;
    return typeof code === "string" ? code : "internal";
  } catch {
    return "internal";
  }
}

/** The stored-look body `{ look }`: a valid look, or null when none is stored. Anything else is `internal`. */
async function readLook(res: Response): Promise<PixelLookResult<PixelLookV2 | null>> {
  const look = ((await res.json()) as { look?: unknown } | null)?.look;
  if (look === null) return { ok: true, value: null };
  const parsed = parseStoredLookV2(look);
  return parsed ? { ok: true, value: parsed } : fail("internal");
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** The member's own look and the org's lists through the one bearer `apiFetch`. Every method resolves to a result and never throws. */
export function createPixelLookApi(fetcher: ApiFetch) {
  async function call<T>(
    path: string,
    init: RequestInit,
    read: (res: Response) => Promise<PixelLookResult<T>>,
  ): Promise<PixelLookResult<T>> {
    let res: Response;
    try {
      res = await fetcher(path, init);
    } catch (e) {
      if (e instanceof ApiAccessError) {
        return fail(e.code === "signed_out" ? "unauthenticated" : e.code);
      }
      return fail("unavailable");
    }
    if (!res.ok) return fail(await errorCode(res));
    try {
      return await read(res);
    } catch {
      return fail("internal");
    }
  }
  const ME = "/api/me/look";

  return {
    get: () => call<PixelLookV2 | null>(ME, { method: "GET" }, readLook),
    /** The index-form look (legacy route) for the surfaces that still draw from it (check-in welcome card). */
    getIndexLook: () =>
      call<PixelLook | null>("/api/me/pixel-look", { method: "GET" }, async (res) => {
        const look = ((await res.json()) as { look?: unknown } | null)?.look;
        return { ok: true, value: parsePixelLook(look) };
      }),
    save: (look: PixelLookV2) =>
      call<PixelLookV2>(
        ME,
        {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(look),
        },
        async (res) => {
          const r = await readLook(res);
          return r.ok && r.value === null ? fail("internal") : (r as PixelLookResult<PixelLookV2>);
        },
      ),
    reset: () => call<null>(ME, { method: "DELETE" }, async () => ({ ok: true, value: null })),
    loadOptions: () =>
      call<CharacterOptionsDto>("/api/character-options", { method: "GET" }, async (res) => {
        const body = (await res.json()) as Partial<CharacterOptionsDto> | null;
        return isObject(body?.colours) && Array.isArray(body?.hairStyles)
          ? { ok: true, value: body as CharacterOptionsDto }
          : fail("internal");
      }),
    loadItems: () =>
      call<WardrobeItemsDto>("/api/wardrobe-items", { method: "GET" }, async (res) => {
        const body = (await res.json()) as Partial<WardrobeItemsDto> | null;
        const items = body?.items;
        return isObject(items) && WARDROBE_SLOTS.every((s) => Array.isArray(items[s]))
          ? { ok: true, value: body as WardrobeItemsDto }
          : fail("internal");
      }),
  };
}

export type PixelLookApi = ReturnType<typeof createPixelLookApi>;
