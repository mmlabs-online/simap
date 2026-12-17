import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import type {
  BuyTicketsInput,
  BuyTicketsResponse,
  LotteryStateDto,
  NextDrawDto,
} from "@/lib/lottery/types";

export type LotteryFailure = {
  ok: false;
  code: string;
  /** The HTTP status; null when no answer arrived (network error or no session). */
  status: number | null;
  /** `draw_closed`: the draw now open for sales. */
  next?: NextDrawDto;
  /** `ticket_cap`: tickets the caller can still buy in the draw. */
  remaining?: number;
  /** `ticket_cap`: the draw's per-member limit (80 or 500). */
  cap?: number;
};
export type LotteryResult<T> = { ok: true; value: T } | LotteryFailure;

/** A state read with the local (perf) times that bracket the request, for the server clock. */
export type TimedLotteryState = {
  state: LotteryStateDto;
  sentAtPerf: number;
  receivedAtPerf: number;
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isBool = (v: unknown): v is boolean => typeof v === "boolean";

/** An absent field is fine (older server); a present one must have its type. */
const isRule = (v: unknown): boolean => v === undefined || v === "exact" || v === "any_order";
const isOptNum = (v: unknown): boolean => v === undefined || isNum(v);

const isDraw = (d: unknown): boolean =>
  isObj(d) &&
  isRule(d.matchRule) &&
  isOptNum(d.twoDigitPrize) &&
  isStr(d.id) &&
  isNum(d.drawNo) &&
  isStr(d.salesCloseAt) &&
  isStr(d.drawAt) &&
  isNum(d.ticketPrice) &&
  isNum(d.jackpot) &&
  isBool(d.jackpotPending) &&
  isStr(d.commitment) &&
  Array.isArray(d.myTickets) &&
  isNum(d.myRemaining);

const isResult = (r: unknown): boolean =>
  isObj(r) &&
  isRule(r.matchRule) &&
  isOptNum(r.twoDigitPrize) &&
  isOptNum(r.twoDigitTicketCount) &&
  isStr(r.id) &&
  isNum(r.drawNo) &&
  isStr(r.drawAt) &&
  isStr(r.number) &&
  isStr(r.salt) &&
  isStr(r.commitment) &&
  isNum(r.jackpot) &&
  isNum(r.winningTicketCount) &&
  isNum(r.prizePerTicket) &&
  (r.winners === null || Array.isArray(r.winners));

/** The body as a state when its shape is right, else undefined. */
export function readState(body: unknown): LotteryStateDto | undefined {
  if (!isObj(body)) return undefined;
  const b = body;
  const s = b.settings;
  const ok =
    isStr(b.serverNow) &&
    isStr(b.orgId) &&
    isBool(b.enabled) &&
    isBool(b.pointsOn) &&
    isObj(s) &&
    isNum(s.ticketPrice) &&
    isBool(s.showWinnerNames) &&
    (s.twoDigitPrize === undefined || isNum(s.twoDigitPrize)) &&
    isNum(b.maxTicketsPerMember) &&
    (b.kiosk === null ||
      (isObj(b.kiosk) &&
        isStr(b.kiosk.roomId) &&
        isNum(b.kiosk.tileX) &&
        (b.kiosk.w === undefined || isNum(b.kiosk.w)) &&
        (b.kiosk.h === undefined || isNum(b.kiosk.h)))) &&
    isBool(b.kioskClosed) &&
    (b.selling === null || isDraw(b.selling)) &&
    (b.closing === null || isDraw(b.closing)) &&
    Array.isArray(b.results) &&
    b.results.every(isResult) &&
    Array.isArray(b.myResults) &&
    isBool(b.settling);
  if (!ok) return undefined;
  // An older server sends no footprint: a 1 x 1 kiosk.
  if (isObj(b.kiosk) && (b.kiosk.w === undefined || b.kiosk.h === undefined))
    return {
      ...b,
      kiosk: { ...b.kiosk, w: b.kiosk.w ?? 1, h: b.kiosk.h ?? 1 },
    } as unknown as LotteryStateDto;
  return body as unknown as LotteryStateDto;
}

const isNext = (n: unknown): n is NextDrawDto =>
  isObj(n) &&
  isStr(n.id) &&
  isNum(n.drawNo) &&
  isStr(n.salesCloseAt) &&
  isStr(n.drawAt) &&
  isNum(n.ticketPrice);

const fail = (code: string, status: number | null): LotteryFailure => ({
  ok: false,
  code,
  status,
});

async function errorOf(res: Response): Promise<LotteryFailure> {
  try {
    const e = ((await res.json()) as { error?: unknown } | null)?.error;
    if (!isObj(e)) return fail("internal", res.status);
    const out = fail(isStr(e.code) ? e.code : "internal", res.status);
    if (isNext(e.next)) out.next = e.next;
    if (isNum(e.remaining)) out.remaining = e.remaining;
    if (isNum(e.cap)) out.cap = e.cap;
    return out;
  } catch {
    return fail("internal", res.status);
  }
}

/** SiLoteri calls (GAM-02, GAM-03). Every method resolves and never throws. */
export function createLotteryApi(
  fetcher: ApiFetch,
  perfNow: () => number = () => performance.now(),
) {
  async function call(path: string, init: RequestInit): Promise<Response | LotteryFailure> {
    try {
      return await fetcher(path, init);
    } catch (e) {
      if (e instanceof ApiAccessError) {
        return fail(e.code === "signed_out" ? "unauthenticated" : e.code, null);
      }
      return fail("unavailable", null);
    }
  }

  return {
    state: async (): Promise<LotteryResult<TimedLotteryState>> => {
      const sentAtPerf = perfNow();
      const res = await call("/api/lottery", { method: "GET" });
      if (!(res instanceof Response)) return res;
      if (!res.ok) return errorOf(res);
      try {
        const state = readState(await res.json());
        const receivedAtPerf = perfNow();
        return state
          ? { ok: true, value: { state, sentAtPerf, receivedAtPerf } }
          : fail("internal", res.status);
      } catch {
        return fail("internal", res.status);
      }
    },

    buy: async (input: BuyTicketsInput): Promise<LotteryResult<BuyTicketsResponse>> => {
      const res = await call("/api/lottery/tickets", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          requestId: input.requestId,
          drawId: input.drawId,
          numbers: input.numbers,
          expectedPrice: input.expectedPrice,
        }),
      });
      if (!(res instanceof Response)) return res;
      if (!res.ok) return errorOf(res);
      try {
        const b: unknown = await res.json();
        return isObj(b) && isNum(b.balance) && isNum(b.charged) && Array.isArray(b.tickets)
          ? { ok: true, value: b as unknown as BuyTicketsResponse }
          : fail("internal", res.status);
      } catch {
        return fail("internal", res.status);
      }
    },
  };
}

export type LotteryApi = ReturnType<typeof createLotteryApi>;
