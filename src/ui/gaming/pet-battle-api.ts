import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import type {
  PetBattleArena,
  PetBattleSettings,
  PetBattleSettingsField,
  PetBattleView,
} from "@/lib/pet-battle/settings";

export type PetBattleResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: string; field?: PetBattleSettingsField };

const PATH = "/api/pet-battles/settings";
const FIELDS: readonly string[] = ["enabled", "maxStake", "dailyStakeCap"];

const fail = (code: string, field?: PetBattleSettingsField): PetBattleResult<never> =>
  field ? { ok: false, code, field } : { ok: false, code };

async function errorOf(res: Response): Promise<PetBattleResult<never>> {
  try {
    const e = ((await res.json()) as { error?: { code?: unknown; field?: unknown } } | null)?.error;
    const code = typeof e?.code === "string" ? e.code : "internal";
    const field = FIELDS.includes(e?.field as string)
      ? (e?.field as PetBattleSettingsField)
      : undefined;
    return fail(code, field);
  } catch {
    return fail("internal");
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

const isArena = (v: unknown): v is PetBattleArena =>
  isObj(v) &&
  typeof v.roomCode === "string" &&
  typeof v.roomName === "string" &&
  typeof v.roomDisabled === "boolean";

/** The body as a view when every key has the right type, else undefined. */
export function readView(body: unknown): PetBattleView | undefined {
  if (!isObj(body)) return undefined;
  const s = body.settings;
  const arenas = body.arenas;
  if (
    !isObj(s) ||
    typeof s.enabled !== "boolean" ||
    typeof s.maxStake !== "number" ||
    typeof s.dailyStakeCap !== "number" ||
    typeof body.pointsOn !== "boolean" ||
    !Array.isArray(arenas) ||
    !arenas.every(isArena)
  ) {
    return undefined;
  }
  return {
    settings: { enabled: s.enabled, maxStake: s.maxStake, dailyStakeCap: s.dailyStakeCap },
    pointsOn: body.pointsOn,
    arenas: arenas.map((a) => ({
      roomCode: a.roomCode,
      roomName: a.roomName,
      roomDisabled: a.roomDisabled,
    })),
  };
}

/** Pet battle settings calls through the one bearer `apiFetch`. Every method resolves to a result and never throws. */
export function createPetBattleApi(fetcher: ApiFetch) {
  async function call(init: RequestInit): Promise<PetBattleResult<PetBattleView | undefined>> {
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

  const get = async (): Promise<PetBattleResult<PetBattleView>> => {
    const r = await call({ method: "GET" });
    if (!r.ok) return r;
    return r.value ? { ok: true, value: r.value } : fail("internal");
  };

  return {
    get,
    /** A 2xx with an unreadable body still means the write happened, so the view is read again. */
    put: async (settings: PetBattleSettings): Promise<PetBattleResult<PetBattleView>> => {
      const body: PetBattleSettings = {
        enabled: settings.enabled,
        maxStake: settings.maxStake,
        dailyStakeCap: settings.dailyStakeCap,
      };
      const r = await call({
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!r.ok) return r;
      return r.value ? { ok: true, value: r.value } : get();
    },
  };
}

export type PetBattleApi = ReturnType<typeof createPetBattleApi>;
