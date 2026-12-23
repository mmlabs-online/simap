import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";

export type MaintenanceResult = { ok: true; value: boolean } | { ok: false; code: string };

const fail = (code: string): { ok: false; code: string } => ({ ok: false, code });

async function errorCode(res: Response): Promise<string> {
  try {
    const code = ((await res.json()) as { error?: { code?: unknown } } | null)?.error?.code;
    return typeof code === "string" ? code : "internal";
  } catch {
    return "internal";
  }
}

async function readEnabled(res: Response): Promise<boolean | undefined> {
  try {
    const enabled = ((await res.json()) as { enabled?: unknown } | null)?.enabled;
    return typeof enabled === "boolean" ? enabled : undefined;
  } catch {
    return undefined;
  }
}

const PATH = "/api/org/maintenance";

/** Maintenance switch calls through the one bearer `apiFetch`. Every method resolves to a result and never throws. */
export function createMaintenanceApi(fetcher: ApiFetch) {
  async function call(
    init: RequestInit,
  ): Promise<{ ok: true; res: Response } | { ok: false; code: string }> {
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
    return { ok: true, res };
  }

  return {
    get: async (): Promise<MaintenanceResult> => {
      const r = await call({ method: "GET" });
      if (!r.ok) return r;
      const enabled = await readEnabled(r.res);
      return enabled === undefined ? fail("internal") : { ok: true, value: enabled };
    },
    /** A 2xx with an unreadable body still means the write happened, so the sent value is returned. */
    put: async (enabled: boolean): Promise<MaintenanceResult> => {
      const r = await call({
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      if (!r.ok) return r;
      return { ok: true, value: (await readEnabled(r.res)) ?? enabled };
    },
  };
}
