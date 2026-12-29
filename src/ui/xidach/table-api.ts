import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import type { OpenRoundInput, PlaceBetInput } from "@/lib/validate/xidach";
import type { MyXidachState, RoomXidachState, XidachAnswer } from "@/lib/xidach/view";
import type { BattleFailure, BattleResult } from "../pet-battle/battle-api";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isBool = (v: unknown): v is boolean => typeof v === "boolean";
/** An optional key: absent, or of this kind. */
const opt = (v: unknown, is: (x: unknown) => boolean): boolean => v === undefined || is(v);

const STATUSES: readonly unknown[] = ["betting", "players", "banker", "finished", "cancelled"];
const ROLES: readonly unknown[] = ["banker", "player", "spectator"];
const RESULTS: readonly unknown[] = ["win", "lose", "tie"];

const isSeated = (p: unknown): p is Record<string, unknown> =>
  isObj(p) &&
  isStr(p.memberId) &&
  isStr(p.name) &&
  isNum(p.cardCount) &&
  (p.cards === null || (Array.isArray(p.cards) && p.cards.every(isStr))) &&
  opt(p.amount, isNum);

function isRound(r: unknown): boolean {
  return (
    isObj(r) &&
    isStr(r.id) &&
    isStr(r.roomId) &&
    STATUSES.includes(r.status) &&
    ROLES.includes(r.you) &&
    isNum(r.minBet) &&
    isNum(r.maxBet) &&
    (r.deadlineAt === null || isStr(r.deadlineAt)) &&
    isSeated(r.banker) &&
    opt(r.banker.bank, isNum) &&
    Array.isArray(r.players) &&
    r.players.every(
      (p: unknown) =>
        isSeated(p) &&
        isNum(p.seat) &&
        opt(p.bet, isNum) &&
        opt(p.result, (x) => RESULTS.includes(x)),
    ) &&
    opt(r.handEnded, isBool) &&
    opt(r.betCap, isNum)
  );
}

/** A round the caller is in. */
const isOwnRound = (r: unknown): boolean =>
  isRound(r) && (r as { you: string }).you !== "spectator";

const isRoomState = (v: unknown): boolean =>
  isObj(v) &&
  isStr(v.serverNow) &&
  isBool(v.hasTable) &&
  isBool(v.enabled) &&
  (v.round === null || isRound(v.round));

const isMyState = (v: unknown): boolean =>
  isObj(v) &&
  isStr(v.serverNow) &&
  isBool(v.enabled) &&
  (v.balance === null || isNum(v.balance)) &&
  (v.round === null || isOwnRound(v.round)) &&
  opt(v.last, isOwnRound);

const isAnswer = (v: unknown): boolean => isObj(v) && isStr(v.serverNow) && isOwnRound(v.round);

const fail = (code: string, status: number | null): BattleFailure => ({ ok: false, code, status });

async function errorOf(res: Response): Promise<BattleFailure> {
  try {
    const e = ((await res.json()) as { error?: unknown } | null)?.error;
    if (!isObj(e)) return fail("internal", res.status);
    const out = fail(isStr(e.code) ? e.code : "internal", res.status);
    if (isNum(e.cap)) out.cap = e.cap;
    const wait = res.headers.get("retry-after");
    if (wait && /^\d+$/.test(wait)) out.retryAfterS = Number(wait);
    return out;
  } catch {
    return fail("internal", res.status);
  }
}

/** Xì dách calls (GAM-15, GAM-16). Every method resolves and never throws. */
export function createXidachApi(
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
  const post = (path: string, body?: unknown, signal?: AbortSignal) =>
    call<XidachAnswer>(
      path,
      {
        method: "POST",
        signal,
        ...(body === undefined
          ? {}
          : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
      },
      isAnswer,
    );
  const of = (id: string) => `/api/xidach/rounds/${encodeURIComponent(id)}`;

  return {
    room: (roomId: string, signal?: AbortSignal) =>
      get<RoomXidachState>(`/api/xidach?roomId=${encodeURIComponent(roomId)}`, isRoomState, signal),
    mine: (signal?: AbortSignal) => get<MyXidachState>("/api/xidach/me", isMyState, signal),
    // The server takes exactly these keys.
    open: (i: OpenRoundInput) =>
      post("/api/xidach/rounds", {
        requestId: i.requestId,
        roomId: i.roomId,
        minBet: i.minBet,
        maxBet: i.maxBet,
        bank: i.bank,
      }),
    bet: (roundId: string, i: PlaceBetInput) =>
      post(`${of(roundId)}/bets`, { requestId: i.requestId, bet: i.bet }),
    cancel: (roundId: string) => post(`${of(roundId)}/cancel`),
    deal: (roundId: string) => post(`${of(roundId)}/deal`),
    /** `cardCount`: what the hand holds as shown, so a re-send never draws twice (D168). */
    draw: (roundId: string, cardCount: number, signal?: AbortSignal) =>
      post(`${of(roundId)}/draw`, { cardCount }, signal),
    stand: (roundId: string, signal?: AbortSignal) =>
      post(`${of(roundId)}/stand`, undefined, signal),
  };
}

export type XidachApi = ReturnType<typeof createXidachApi>;
