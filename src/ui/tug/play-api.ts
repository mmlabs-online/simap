/** The three tug-of-war calls over `apiFetch` (GAM-20). Every method resolves and never throws. */
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import type { PlayResultInput, StartPlayInput } from "@/lib/validate/tug";
import type { BattleFailure, BattleResult } from "../pet-battle/battle-api";
import type { TugPlayApi } from "./play-flow";

/** A try that hangs, also in the token renewal, must not hold up the next one. */
export const TUG_TRY_MS = 10_000;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isBool = (v: unknown): v is boolean => typeof v === "boolean";

const OPPONENTS: readonly unknown[] = ["cat", "buffalo", "monkey", "elephant", "dragon"];
const PLAY_STATUSES: readonly unknown[] = ["running", "won", "lost", "unfinished"];
const RUNGS: readonly unknown[] = ["open", "beaten", "locked"];

const isMine = (v: unknown): boolean =>
  isObj(v) &&
  isStr(v.serverNow) &&
  isBool(v.enabled) &&
  isBool(v.pointsOn) &&
  isBool(v.eventRunning) &&
  isBool(v.canPlay) &&
  (v.balance === null || isNum(v.balance)) &&
  isNum(v.fee) &&
  (v.busyUntil === null || isStr(v.busyUntil)) &&
  Array.isArray(v.opponents) &&
  v.opponents.every(
    (o: unknown) =>
      isObj(o) && OPPONENTS.includes(o.id) && isNum(o.reward) && RUNGS.includes(o.state),
  );

const isStarted = (v: unknown): boolean =>
  isObj(v) &&
  isStr(v.serverNow) &&
  isObj(v.play) &&
  isStr(v.play.id) &&
  OPPONENTS.includes(v.play.opponent) &&
  PLAY_STATUSES.includes(v.play.status) &&
  isNum(v.play.rulesVersion) &&
  isNum(v.play.seed) &&
  isStr(v.play.startedAt) &&
  isStr(v.play.matchEndsAt) &&
  isStr(v.play.resultUntil) &&
  isNum(v.play.fee) &&
  isNum(v.play.reward);

const isSettled = (v: unknown): boolean =>
  isObj(v) &&
  isObj(v.play) &&
  isStr(v.play.id) &&
  OPPONENTS.includes(v.play.opponent) &&
  (v.play.status === "won" || v.play.status === "lost") &&
  isNum(v.play.reward) &&
  isBool(v.play.rewardPaid);

const fail = (code: string, status: number | null): BattleFailure => ({ ok: false, code, status });

async function errorOf(res: Response): Promise<BattleFailure> {
  let code = "internal";
  try {
    const e = ((await res.json()) as { error?: unknown } | null)?.error;
    if (isObj(e) && isStr(e.code)) code = e.code;
  } catch {
    // unreadable body
  }
  const out = fail(code, res.status);
  const wait = res.headers.get("retry-after");
  if (wait && /^\d+$/.test(wait)) out.retryAfterS = Number(wait);
  return out;
}

export function createTugPlayApi(
  fetcher: ApiFetch,
  perfNow: () => number = () => performance.now(),
): TugPlayApi {
  async function attempt<T>(
    path: string,
    init: RequestInit,
    shape: (v: unknown) => boolean,
  ): Promise<BattleResult<T>> {
    const sentAtPerf = perfNow();
    let res: Response;
    try {
      res = await fetcher(path, init);
    } catch (e) {
      if (e instanceof ApiAccessError) {
        return fail(e.code === "signed_out" ? "unauthenticated" : e.code, null);
      }
      return fail("unavailable", null);
    }
    if (!res.ok) return errorOf(res);
    try {
      const body: unknown = await res.json();
      return shape(body)
        ? { ok: true, value: { value: body as T, sentAtPerf, receivedAtPerf: perfNow() } }
        : fail("internal", res.status);
    } catch {
      return fail("internal", res.status);
    }
  }

  function call<T>(
    path: string,
    init: RequestInit,
    shape: (v: unknown) => boolean,
  ): Promise<BattleResult<T>> {
    const abort = new AbortController();
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        abort.abort();
        resolve(fail("unavailable", null));
      }, TUG_TRY_MS);
      void attempt<T>(path, { ...init, signal: abort.signal }, shape).then((res) => {
        clearTimeout(timer);
        resolve(res);
      });
    });
  }

  const post = <T>(path: string, body: unknown, shape: (v: unknown) => boolean) =>
    call<T>(
      path,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      },
      shape,
    );

  return {
    mine: () => call("/api/tug/me", { method: "GET" }, isMine),
    // The server takes exactly these keys.
    start: (i: StartPlayInput) =>
      post(
        "/api/tug/plays",
        {
          requestId: i.requestId,
          roomId: i.roomId,
          x: i.x,
          y: i.y,
          opponent: i.opponent,
          rulesVersion: i.rulesVersion,
        },
        isStarted,
      ),
    result: (id: string, i: PlayResultInput) =>
      post(
        `/api/tug/plays/${encodeURIComponent(id)}/result`,
        { hold: i.hold, input: i.input },
        isSettled,
      ),
  };
}
