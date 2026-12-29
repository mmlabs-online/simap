import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import type { XidachSettingsView, XidachTable } from "@/lib/xidach/settings";

export type XidachResult = { ok: true; value: XidachSettingsView } | { ok: false; code: string };

const PATH = "/api/xidach/settings";

const fail = (code: string) => ({ ok: false as const, code });

async function errorOf(res: Response) {
  try {
    const e = ((await res.json()) as { error?: { code?: unknown } } | null)?.error;
    return fail(typeof e?.code === "string" ? e.code : "internal");
  } catch {
    return fail("internal");
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

const isTable = (v: unknown): v is XidachTable =>
  isObj(v) &&
  typeof v.roomCode === "string" &&
  typeof v.roomName === "string" &&
  typeof v.roomDisabled === "boolean";

/** The body as a view when every key has the right type, else undefined. */
function readView(body: unknown): XidachSettingsView | undefined {
  if (!isObj(body)) return undefined;
  const { enabled, pointsOn, eventRunning, tables } = body;
  if (
    typeof enabled !== "boolean" ||
    typeof pointsOn !== "boolean" ||
    typeof eventRunning !== "boolean" ||
    !Array.isArray(tables) ||
    !tables.every(isTable)
  ) {
    return undefined;
  }
  return {
    enabled,
    pointsOn,
    eventRunning,
    tables: tables.map((t) => ({
      roomCode: t.roomCode,
      roomName: t.roomName,
      roomDisabled: t.roomDisabled,
    })),
  };
}

/** Xì dách settings calls through the one bearer `apiFetch`. Every method resolves to a result and never throws. */
export function createXidachApi(fetcher: ApiFetch) {
  async function call(
    init: RequestInit,
  ): Promise<{ ok: true; value: XidachSettingsView | undefined } | { ok: false; code: string }> {
    let res: Response;
    try {
      res = await fetcher(PATH, init);
    } catch (e) {
      if (e instanceof ApiAccessError)
        return fail(e.code === "signed_out" ? "unauthenticated" : e.code);
      return fail("unavailable");
    }
    if (!res.ok) return errorOf(res);
    try {
      return { ok: true, value: readView(await res.json()) };
    } catch {
      return { ok: true, value: undefined };
    }
  }

  const get = async (): Promise<XidachResult> => {
    const r = await call({ method: "GET" });
    if (!r.ok) return r;
    return r.value ? { ok: true, value: r.value } : fail("internal");
  };

  return {
    get,
    /** A 2xx with an unreadable body still means the write happened, so the view is read again. */
    put: async (enabled: boolean): Promise<XidachResult> => {
      const r = await call({
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      if (!r.ok) return r;
      return r.value ? { ok: true, value: r.value } : get();
    },
  };
}

export type XidachApi = ReturnType<typeof createXidachApi>;
