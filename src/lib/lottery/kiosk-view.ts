import { AMBIENT_TICK_MS } from "@/lib/sprites/ambient";
import { countdownText, jackpotText, utc7Clock } from "./led";
import { headlineDraw, newResult, panelMode } from "./panel";
import type { LotteryStateDto, ResultDto } from "./types";

/** Draw moment timeline from `settledAt` (GAM-04): the digits stop one by one, then the bubble stays. All on the 125 ms grid. */
export const ROLL_STOPS_MS = [2000, 2900, 3800] as const;
export const ROLL_MS = 4000;
export const BUBBLE_MS = 6000;
/** The kiosk result bubble holds up to this many characters (the 2-digit count must fit, D219). */
export const KIOSK_BUBBLE_CHARS = 64;
export const MOMENT_MS = ROLL_MS + BUBBLE_MS;
export const LAMP_SLOW_MS = 1000;
export const LAMP_FAST_MS = 250;
export const LAMP_ROLL_MS = AMBIENT_TICK_MS;
export const LAST_MINUTES_MS = 300_000;
/** The fast blink starts this long before the draw: the last 5 minutes, or the last fifth of an interval under 25 minutes (GAM-04). */
export const blinkWindowMs = (intervalMinutes: number): number =>
  Math.min(LAST_MINUTES_MS, (intervalMinutes * 60_000) / 5);
/** The jackpot counts up to the rolled-over amount over this long. */
export const COUNT_MS = 2000;

export type KioskMoment = { result: ResultDto; t0: number };
export type MomentPhase = "roll" | "bubble" | "done";

/**
 * The moment a viewer plays for a state read: only for a result that is new to this viewer (never on the first
 * read, so a late viewer sees the panel only, GAM-04), not played yet, and still inside the moment window.
 */
export function nextMoment(
  prev: LotteryStateDto | null,
  next: LotteryStateDto,
  serverMs: number,
  playedId: string | null,
): KioskMoment | null {
  const result = newResult(prev, next);
  if (!result || result.id === playedId) return null;
  const t0 = Date.parse(result.settledAt);
  if (Number.isNaN(t0) || serverMs - t0 >= MOMENT_MS) return null;
  return { result, t0 };
}

export const momentEnd = (m: KioskMoment): number => m.t0 + MOMENT_MS;

/** Roll until 4 s, bubble until 10 s, then done. Reduced motion: the bubble from the start. */
export function momentPhase(m: KioskMoment, serverMs: number, reduced: boolean): MomentPhase {
  const e = serverMs - m.t0;
  if (e >= MOMENT_MS) return "done";
  return reduced || e >= ROLL_MS ? "bubble" : "roll";
}

const fnv1a = (s: string): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
};

/** A cosmetic rolling digit: a pure function of the draw id, the place and the server time, one change per 125 ms. */
export const rollDigit = (drawId: string, i: number, serverMs: number): number =>
  (fnv1a(drawId) + 3 * i + 7 * Math.floor(serverMs / AMBIENT_TICK_MS)) % 10;

/** The three digits at `serverMs`: each rolls until its stop, then shows the result's digit. */
export function digitsAt(m: KioskMoment, serverMs: number): string[] {
  return ROLL_STOPS_MS.map((stop, i) =>
    serverMs - m.t0 >= stop
      ? (m.result.number[i] ?? "0")
      : String(rollDigit(m.result.id, i, serverMs)),
  );
}

/** Integer ease-out from `from` to `to` over `COUNT_MS`; ends exactly at `to`; no count-down. */
export function countUp(from: number, to: number, elapsedMs: number): number {
  if (to <= from || elapsedMs >= COUNT_MS) return to;
  if (elapsedMs <= 0) return from;
  const p = elapsedMs / COUNT_MS;
  return Math.min(to, Math.round(from + (to - from) * (1 - (1 - p) * (1 - p))));
}

/** The three lamps: slow blink, faster in the blink window (`blinkWindowMs`), a chase while the digits roll, dark when closed. */
export function lampsLit(o: {
  closed: boolean;
  rolling: boolean;
  remainingMs: number;
  blinkWindowMs: number;
  serverMs: number;
  reduced: boolean;
}): boolean[] {
  if (o.closed) return [false, false, false];
  if (o.reduced) return [true, true, true];
  if (o.rolling) {
    const k = Math.floor(o.serverMs / LAMP_ROLL_MS) % 3;
    return [k === 0, k === 1, k === 2];
  }
  const period = o.remainingMs <= o.blinkWindowMs ? LAMP_FAST_MS : LAMP_SLOW_MS;
  const k = Math.floor(o.serverMs / period);
  return [0, 1, 2].map((i) => (k + i) % 2 === 0);
}

export type KioskView = {
  /** The two LED lines (jackpot above, countdown below), null when the LED is dark. */
  led: { top: string; bottom: string } | null;
  lamps: boolean[];
  /** The three digits while they roll, else null. */
  digits: string[] | null;
  phase: "idle" | "roll" | "bubble";
  /** The result the bubble shows. */
  bubble: ResultDto | null;
};

/** What the kiosk shows at `serverMs`; pure, so every viewer with the same state and time sees the same thing. */
export function kioskView(i: {
  state: LotteryStateDto;
  serverMs: number;
  moment: KioskMoment | null;
  reduced: boolean;
}): KioskView {
  const { state, serverMs, reduced } = i;
  const phase = i.moment ? momentPhase(i.moment, serverMs, reduced) : "done";
  const moment = i.moment && phase !== "done" ? i.moment : null;
  const head = headlineDraw(state);
  const mode = panelMode(state);
  const closed = mode === "closed" && !moment;
  const remainingMs = head ? Date.parse(head.drawAt) - serverMs : Number.POSITIVE_INFINITY;
  const rolling = moment !== null && phase === "roll";

  const next = (): string =>
    head ? (reduced ? utc7Clock(head.drawAt) : countdownText(remainingMs)) : "-:--:--";
  let led: KioskView["led"] = null;
  if (moment) {
    const reset = head?.jackpot ?? 0;
    if (phase === "roll") led = { top: jackpotText(moment.result.jackpot), bottom: "-:--:--" };
    else if (moment.result.winningTicketCount > 0 || reduced)
      led = { top: jackpotText(reset), bottom: next() };
    else
      led = {
        top: jackpotText(countUp(moment.result.jackpot, reset, serverMs - moment.t0 - ROLL_MS)),
        bottom: next(),
      };
  } else if (head && !closed) {
    led = { top: head.jackpotPending ? "---" : jackpotText(head.jackpot), bottom: next() };
  }

  return {
    led,
    lamps: lampsLit({
      closed,
      rolling,
      remainingMs,
      blinkWindowMs: blinkWindowMs(state.settings.intervalMinutes),
      serverMs,
      reduced,
    }),
    digits: rolling && moment ? digitsAt(moment, serverMs) : null,
    phase: moment ? (phase === "roll" ? "roll" : "bubble") : "idle",
    bubble: moment && phase === "bubble" ? moment.result : null,
  };
}

/** Changes exactly when the painted face or the phase changes, so the canvas repaints only then (VIS-05). */
export const kioskViewKey = (v: KioskView): string =>
  [
    v.led ? `${v.led.top}/${v.led.bottom}` : "",
    v.lamps.map((l) => (l ? 1 : 0)).join(""),
    v.digits?.join("") ?? "",
    v.phase,
  ].join("|");

/** The kiosk animates only while the tab is visible, motion is allowed, and the kiosk is open or a moment plays. */
export const kioskTicking = (o: {
  hidden: boolean;
  reduced: boolean;
  closed: boolean;
  moment: boolean;
}): boolean => !o.hidden && !o.reduced && (!o.closed || o.moment);
