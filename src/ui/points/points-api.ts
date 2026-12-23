import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { POINTS_SETTINGS_COLUMNS, type PointsSettings } from "@/lib/points/settings";

export type PointsResult<T> = { ok: true; value: T } | { ok: false; code: string };

const fail = (code: string): { ok: false; code: string } => ({ ok: false, code });

async function errorCode(res: Response): Promise<string> {
  try {
    const code = ((await res.json()) as { error?: { code?: unknown } } | null)?.error?.code;
    return typeof code === "string" ? code : "internal";
  } catch {
    return "internal";
  }
}

const PATH = "/api/admin/points/settings";
const BOOLEAN_KEYS = new Set([
  "enabled",
  "checkinOn",
  "checkinEarlyOn",
  "deviceReturnOnTimeOn",
  "profileCompleteOn",
  "eventRankingOn",
]);

/** The body's `settings` when every key is present with the right type. */
function readSettings(body: unknown): PointsSettings | undefined {
  const s = (body as { settings?: unknown } | null)?.settings;
  if (typeof s !== "object" || s === null) return undefined;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(POINTS_SETTINGS_COLUMNS)) {
    const rec = s as Record<string, unknown>;
    // A previous server (rollout) still names the budget `managerMonthlyBudget`.
    let v = key === "managerWeeklyBudget" ? (rec[key] ?? rec.managerMonthlyBudget) : rec[key];
    // A previous server has no event ranking.
    if (key === "eventRankingOn") v ??= false;
    if (typeof v !== (BOOLEAN_KEYS.has(key) ? "boolean" : "number")) return undefined;
    out[key] = v;
  }
  return out as PointsSettings;
}

/** Points settings calls through the one bearer `apiFetch`. Every method resolves to a result and never throws. */
export function createPointsApi(fetcher: ApiFetch) {
  async function call(init: RequestInit): Promise<PointsResult<Response>> {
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

  async function readBody(res: Response): Promise<PointsSettings | undefined> {
    try {
      return readSettings(await res.json());
    } catch {
      return undefined;
    }
  }

  return {
    get: async (): Promise<PointsResult<PointsSettings>> => {
      const r = await call({ method: "GET" });
      if (!r.ok) return r;
      const settings = await readBody(r.value);
      return settings === undefined ? fail("internal") : { ok: true, value: settings };
    },
    /** A 2xx with an unreadable body still means the write happened, so the sent settings are returned. */
    put: async (
      settings: PointsSettings,
      saved?: PointsSettings,
    ): Promise<PointsResult<PointsSettings>> => {
      // The 14-key form keeps the stored check-in rule, so a stale tab cannot turn it back off.
      const keepCheckin =
        saved !== undefined &&
        settings.checkinOn === saved.checkinOn &&
        settings.checkinPoints === saved.checkinPoints;
      // Sent only when changed: a stale form cannot undo another Admin's switch, and a previous server accepts the body.
      const keepEvent = saved !== undefined && settings.eventRankingOn === saved.eventRankingOn;
      const body: Record<string, unknown> = {};
      for (const key of Object.keys(POINTS_SETTINGS_COLUMNS)) {
        if (keepCheckin && (key === "checkinOn" || key === "checkinPoints")) continue;
        if (keepEvent && key === "eventRankingOn") continue;
        body[key] = settings[key as keyof PointsSettings];
      }
      const r = await call({
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!r.ok) return r;
      return { ok: true, value: (await readBody(r.value)) ?? settings };
    },
  };
}

export type PointsApi = ReturnType<typeof createPointsApi>;
