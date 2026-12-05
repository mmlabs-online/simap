import type { OptionPatchValue } from "@/lib/character-options/types";
import type { ApiFetch } from "@/lib/api/fetch";
import type { WardrobeItemDto, WardrobeItemsDto, WardrobeSlot } from "@/lib/wardrobe/types";
import { apiCall } from "../mapItems/map-items-api";
import type { CharactersResult } from "./characters-api";

const base = "/api/wardrobe-items";
const JSON_HEADERS = { "content-type": "application/json" };
const send = (method: string, body: unknown): RequestInit => ({
  method,
  headers: JSON_HEADERS,
  body: JSON.stringify(body),
});

const png = (method: string, bytes: Uint8Array<ArrayBuffer>): RequestInit => ({
  method,
  headers: { "content-type": "image/png" },
  body: new Blob([bytes], { type: "image/png" }),
});

/** Wardrobe item calls through the one bearer `apiFetch`. Every method resolves to a result and never throws. */
export function createWardrobeApi(fetcher: ApiFetch) {
  const call = <T>(path: string, init: RequestInit, key?: string) =>
    apiCall<T>(fetcher, path, init, async (res) => {
      const body = (await res.json()) as unknown;
      const value = key ? (body as Record<string, unknown> | null)?.[key] : body;
      if (key && value === undefined) return { ok: false, code: "internal" };
      return { ok: true, value: value as T };
    });

  return {
    load: (): Promise<CharactersResult<WardrobeItemsDto>> =>
      apiCall<WardrobeItemsDto>(fetcher, base, { method: "GET" }, async (res) => {
        const body = (await res.json()) as Partial<WardrobeItemsDto> | null;
        const items = body?.items;
        return typeof items === "object" && items !== null
          ? { ok: true, value: body as WardrobeItemsDto }
          : { ok: false, code: "internal" };
      }),
    patchItem: (id: string, body: OptionPatchValue) =>
      call<WardrobeItemDto>(`${base}/${encodeURIComponent(id)}`, send("PATCH", body)),
    reorderItems: (slot: WardrobeSlot, ids: string[]) =>
      call<WardrobeItemDto[]>(`${base}/order`, send("PUT", { slot, ids }), "items"),
    createItem: (query: string, bytes: Uint8Array<ArrayBuffer>) =>
      call<WardrobeItemDto>(`${base}?${query}`, png("POST", bytes)),
    replaceSheet: (id: string, bytes: Uint8Array<ArrayBuffer>) =>
      call<WardrobeItemDto>(
        `${base}/${encodeURIComponent(id)}/sheet?licence=confirmed`,
        png("PUT", bytes),
      ),
  };
}

export type WardrobeApi = ReturnType<typeof createWardrobeApi>;
