import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { readSeasonSetting, type Season } from "@/lib/season";

export type ThemeResult<T> = { ok: true; value: T } | { ok: false; code: string };

const fail = (code: string): { ok: false; code: string } => ({ ok: false, code });

async function errorCode(res: Response): Promise<string> {
  try {
    const code = ((await res.json()) as { error?: { code?: unknown } } | null)?.error?.code;
    return typeof code === "string" ? code : "internal";
  } catch {
    return "internal";
  }
}

const PATH = "/api/org/settings";

/** Org setting calls through the one bearer `apiFetch`. Every method resolves to a result and never throws. */
export function createThemeApi(fetcher: ApiFetch) {
  async function call(init: RequestInit): Promise<ThemeResult<Response>> {
    let res: Response;
    try {
      res = await fetcher(PATH, init);
    } catch (e) {
      if (e instanceof ApiAccessError) {
        return fail(e.code === "signed_out" ? "unauthenticated" : e.code);
      }
      return fail("unavailable");
    }
    if (!res.ok) return fail(await errorCode(res));
    return { ok: true, value: res };
  }

  async function readBody(res: Response): Promise<Season | null | undefined> {
    try {
      return readSeasonSetting(await res.json());
    } catch {
      return undefined;
    }
  }

  return {
    get: async (): Promise<ThemeResult<Season | null>> => {
      const r = await call({ method: "GET" });
      if (!r.ok) return r;
      const season = await readBody(r.value);
      return season === undefined ? fail("internal") : { ok: true, value: season };
    },
    /** A 2xx with an unreadable body still means the write happened, so the sent season is returned. */
    put: async (season: Season | null): Promise<ThemeResult<Season | null>> => {
      const r = await call({
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ season }),
      });
      if (!r.ok) return r;
      const saved = await readBody(r.value);
      return { ok: true, value: saved === undefined ? season : saved };
    },
  };
}

export type ThemeApi = ReturnType<typeof createThemeApi>;
