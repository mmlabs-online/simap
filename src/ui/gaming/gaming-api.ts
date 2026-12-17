import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import type {
  LotteryAdminView,
  LotterySettings,
  LotterySettingsField,
} from "@/lib/lottery/settings";

export type GamingResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: string; field?: LotterySettingsField };

const PATH = "/api/lottery/settings";
const FIELDS: readonly string[] = [
  "drawInterval",
  "ticketPrice",
  "startingJackpot",
  "twoDigitPrize",
];

const fail = (code: string, field?: LotterySettingsField): GamingResult<never> =>
  field ? { ok: false, code, field } : { ok: false, code };

async function errorOf(res: Response): Promise<GamingResult<never>> {
  try {
    const e = ((await res.json()) as { error?: { code?: unknown; field?: unknown } } | null)?.error;
    const code = typeof e?.code === "string" ? e.code : "internal";
    const field = FIELDS.includes(e?.field as string)
      ? (e?.field as LotterySettingsField)
      : undefined;
    return fail(code, field);
  } catch {
    return fail("internal");
  }
}

const isNum = (v: unknown): v is number => typeof v === "number";
const isBool = (v: unknown): v is boolean => typeof v === "boolean";
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** The body as a view when every key has the right type, else undefined. */
export function readView(body: unknown): LotteryAdminView | undefined {
  if (!isObj(body)) return undefined;
  const s = body.settings;
  if (
    !isObj(s) ||
    !isBool(s.enabled) ||
    !isNum(s.intervalMinutes) ||
    !isNum(s.ticketPrice) ||
    !isNum(s.startingJackpot) ||
    !isBool(s.showWinnerNames) ||
    !isNum(s.twoDigitPrize) ||
    !isBool(body.pointsOn)
  ) {
    return undefined;
  }
  const d = body.draw;
  if (
    d !== null &&
    !(
      isObj(d) &&
      isNum(d.drawNo) &&
      typeof d.drawAt === "string" &&
      isNum(d.jackpot) &&
      isNum(d.ticketsSold)
    )
  ) {
    return undefined;
  }
  const k = body.kiosk;
  if (
    k !== null &&
    !(
      isObj(k) &&
      typeof k.roomCode === "string" &&
      typeof k.roomName === "string" &&
      isBool(k.roomDisabled)
    )
  ) {
    return undefined;
  }
  return {
    settings: {
      enabled: s.enabled,
      intervalMinutes: s.intervalMinutes,
      ticketPrice: s.ticketPrice,
      startingJackpot: s.startingJackpot,
      showWinnerNames: s.showWinnerNames,
      twoDigitPrize: s.twoDigitPrize,
    },
    pointsOn: body.pointsOn,
    draw:
      d === null
        ? null
        : {
            drawNo: d.drawNo as number,
            drawAt: d.drawAt as string,
            jackpot: d.jackpot as number,
            ticketsSold: d.ticketsSold as number,
          },
    kiosk:
      k === null
        ? null
        : {
            roomCode: k.roomCode as string,
            roomName: k.roomName as string,
            roomDisabled: k.roomDisabled as boolean,
          },
  };
}

/** Gaming settings calls through the one bearer `apiFetch`. Every method resolves to a result and never throws. */
export function createGamingApi(fetcher: ApiFetch) {
  async function call(init: RequestInit): Promise<GamingResult<LotteryAdminView | undefined>> {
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

  const get = async (): Promise<GamingResult<LotteryAdminView>> => {
    const r = await call({ method: "GET" });
    if (!r.ok) return r;
    return r.value ? { ok: true, value: r.value } : fail("internal");
  };

  return {
    get,
    /** A 2xx with an unreadable body still means the write happened, so the view is read again. */
    put: async (settings: LotterySettings): Promise<GamingResult<LotteryAdminView>> => {
      const body: LotterySettings = {
        enabled: settings.enabled,
        intervalMinutes: settings.intervalMinutes,
        ticketPrice: settings.ticketPrice,
        startingJackpot: settings.startingJackpot,
        showWinnerNames: settings.showWinnerNames,
        twoDigitPrize: settings.twoDigitPrize,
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

export type GamingApi = ReturnType<typeof createGamingApi>;
