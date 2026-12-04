import type {
  CharacterOptionsDto,
  ColourCreateValue,
  ColourDto,
  ColourKind,
  HairStyleDto,
  OptionPatchValue,
} from "@/lib/character-options/types";
import type { ApiFetch } from "@/lib/api/fetch";
import { apiCall, type MapItemsResult } from "../mapItems/map-items-api";

export type CharactersResult<T> = MapItemsResult<T>;

/** One write call; only its success matters to the page. */
export type WriteRun = () => Promise<CharactersResult<unknown>>;

const base = "/api/character-options";
const JSON_HEADERS = { "content-type": "application/json" };
const send = (method: string, body: unknown): RequestInit => ({
  method,
  headers: JSON_HEADERS,
  body: JSON.stringify(body),
});

/** Character option calls through the one bearer `apiFetch`. Every method resolves to a result and never throws. */
export function createCharactersApi(fetcher: ApiFetch) {
  const call = <T>(path: string, init: RequestInit, key?: string) =>
    apiCall<T>(fetcher, path, init, async (res) => {
      const body = (await res.json()) as unknown;
      const value = key ? (body as Record<string, unknown> | null)?.[key] : body;
      return { ok: true, value: value as T };
    });

  return {
    load: () =>
      apiCall<CharacterOptionsDto>(fetcher, base, { method: "GET" }, async (res) => {
        const body = (await res.json()) as Partial<CharacterOptionsDto> | null;
        const colours = body?.colours;
        return typeof colours === "object" && colours !== null && Array.isArray(body?.hairStyles)
          ? { ok: true, value: body as CharacterOptionsDto }
          : { ok: false, code: "internal" };
      }),
    createColour: (body: ColourCreateValue) =>
      call<ColourDto>(`${base}/colours`, send("POST", body)),
    patchColour: (id: string, body: OptionPatchValue) =>
      call<ColourDto>(`${base}/colours/${encodeURIComponent(id)}`, send("PATCH", body)),
    patchHairStyle: (id: string, body: OptionPatchValue) =>
      call<HairStyleDto>(`${base}/hair-styles/${encodeURIComponent(id)}`, send("PATCH", body)),
    reorderColours: (kind: ColourKind, ids: string[]) =>
      call<ColourDto[]>(`${base}/colours/order`, send("PUT", { kind, ids }), "colours"),
    reorderHairStyles: (ids: string[]) =>
      call<HairStyleDto[]>(`${base}/hair-styles/order`, send("PUT", { ids }), "hairStyles"),
  };
}

export type CharactersApi = ReturnType<typeof createCharactersApi>;
