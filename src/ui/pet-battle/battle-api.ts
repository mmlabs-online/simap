import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import type { PetMove } from "@/lib/pet-battle/rules";
import type { BattleAnswer, MyBattleState, RoomBattleState } from "@/lib/pet-battle/view";

export type BattleFailure = {
  ok: false;
  code: string;
  /** The HTTP status; null when no answer arrived (network error or no session). */
  status: number | null;
  /** `stake_limit`: the highest stake. */
  cap?: number;
  /** `daily_stake_limit`: what is left of today's cap. */
  remaining?: number;
  /** `too_many_challenges`: the `Retry-After` seconds. */
  retryAfterS?: number;
};
/** An answer with the local (perf) times that bracket the request, for the server clock. */
export type Timed<T> = { value: T; sentAtPerf: number; receivedAtPerf: number };
export type BattleResult<T> = { ok: true; value: Timed<T> } | BattleFailure;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isBool = (v: unknown): v is boolean => typeof v === "boolean";

const STATUSES: readonly unknown[] = ["open", "cancelled", "expired", "running", "finished"];

const isPet = (p: unknown): boolean => isObj(p) && isStr(p.key) && isStr(p.name);
const isFighter = (f: unknown): boolean =>
  isObj(f) && isStr(f.memberId) && isStr(f.name) && isPet(f.pet) && isNum(f.hp);

function isBattle(b: unknown): boolean {
  if (!isObj(b)) return false;
  const base =
    isStr(b.id) &&
    isStr(b.roomId) &&
    STATUSES.includes(b.status) &&
    isFighter(b.challenger) &&
    (b.opponent === null || isFighter(b.opponent)) &&
    (b.expiresAt === null || isStr(b.expiresAt)) &&
    (b.round === null || (isObj(b.round) && isNum(b.round.no) && isStr(b.round.deadlineAt))) &&
    Array.isArray(b.past) &&
    (b.result === null || isObj(b.result));
  if (!base) return false;
  if (b.you === "spectator") return b.stake === null || isNum(b.stake);
  return (
    (b.you === "challenger" || b.you === "opponent") && isNum(b.stake) && isBool(b.opponentReady)
  );
}

const isFighterBattle = (b: unknown): boolean =>
  isBattle(b) && (b as { you: string }).you !== "spectator";

const isRoomState = (v: unknown): boolean =>
  isObj(v) &&
  isStr(v.serverNow) &&
  isBool(v.arena) &&
  isBool(v.enabled) &&
  (v.battle === null || isBattle(v.battle));

const isMyState = (v: unknown): boolean =>
  isObj(v) &&
  isStr(v.serverNow) &&
  isBool(v.enabled) &&
  isNum(v.maxStake) &&
  isNum(v.dailyLeft) &&
  (v.balance === null || isNum(v.balance)) &&
  (v.pet === null || isPet(v.pet)) &&
  (v.battle === null || isFighterBattle(v.battle));

const isAnswer = (v: unknown): boolean =>
  isObj(v) && isStr(v.serverNow) && isFighterBattle(v.battle);

const fail = (code: string, status: number | null): BattleFailure => ({ ok: false, code, status });

async function errorOf(res: Response): Promise<BattleFailure> {
  try {
    const e = ((await res.json()) as { error?: unknown } | null)?.error;
    if (!isObj(e)) return fail("internal", res.status);
    const out = fail(isStr(e.code) ? e.code : "internal", res.status);
    if (isNum(e.cap)) out.cap = e.cap;
    if (isNum(e.remaining)) out.remaining = e.remaining;
    const wait = res.headers.get("retry-after");
    if (wait && /^\d+$/.test(wait)) out.retryAfterS = Number(wait);
    return out;
  } catch {
    return fail("internal", res.status);
  }
}

/** Pet battle calls (GAM-09, GAM-10). Every method resolves and never throws. */
export function createBattleApi(
  fetcher: ApiFetch,
  perfNow: () => number = () => performance.now(),
) {
  async function call<T>(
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

  const get = <T>(path: string, shape: (v: unknown) => boolean, signal?: AbortSignal) =>
    call<T>(path, { method: "GET", signal }, shape);
  const post = (path: string, body?: unknown, extra: RequestInit = {}) =>
    call<BattleAnswer>(
      path,
      {
        method: "POST",
        ...(body === undefined
          ? {}
          : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
        ...extra,
      },
      isAnswer,
    );
  const of = (id: string) => `/api/pet-battles/${encodeURIComponent(id)}`;

  return {
    room: (roomId: string, signal?: AbortSignal) =>
      get<RoomBattleState>(
        `/api/pet-battles?roomId=${encodeURIComponent(roomId)}`,
        isRoomState,
        signal,
      ),
    mine: (signal?: AbortSignal) => get<MyBattleState>("/api/pet-battles/me", isMyState, signal),
    one: (id: string, signal?: AbortSignal) => get<BattleAnswer>(of(id), isAnswer, signal),
    open: (i: { requestId: string; roomId: string; stake: number }) =>
      post("/api/pet-battles", { requestId: i.requestId, roomId: i.roomId, stake: i.stake }),
    accept: (id: string, requestId: string) => post(`${of(id)}/accept`, { requestId }),
    /** `keepalive`: sent while the page is going away. */
    cancel: (id: string, o: { keepalive?: boolean } = {}) =>
      post(`${of(id)}/cancel`, undefined, o.keepalive ? { keepalive: true } : {}),
    move: (id: string, round: number, move: PetMove, signal?: AbortSignal) =>
      post(`${of(id)}/moves`, { round, move }, { signal }),
    giveUp: (id: string, signal?: AbortSignal) => post(`${of(id)}/give-up`, undefined, { signal }),
  };
}

export type BattleApi = ReturnType<typeof createBattleApi>;
