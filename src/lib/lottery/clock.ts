import { checkinTime } from "@/lib/presence/whos-here";
import { workDateUtc7 } from "@/lib/presence/work-date";

/** Server time pinned to a local perf time: `serverMs` was the server's time when `performance.now()` read `atPerf`. */
export type ServerClock = { serverMs: number; atPerf: number };

const MAX_HALF_RTT_MS = 2000;

/** The clock from one state read: `serverNow` plus half the round trip (clamped to 2 s). Null when `serverNow` is unparseable. */
export function clockFrom(i: {
  serverNow: string;
  sentAtPerf: number;
  receivedAtPerf: number;
}): ServerClock | null {
  const t = Date.parse(i.serverNow);
  if (Number.isNaN(t)) return null;
  const rtt = Math.min(Math.max(i.receivedAtPerf - i.sentAtPerf, 0), MAX_HALF_RTT_MS);
  return { serverMs: t + rtt / 2, atPerf: i.receivedAtPerf };
}

/** The server time now, from perf time (immune to wall-clock changes and skew). */
export const serverNowMs = (c: ServerClock, nowPerf: number): number =>
  c.serverMs + (nowPerf - c.atPerf);

/** Milliseconds until an ISO instant on the server's clock; negative after it. NaN when unparseable. */
export const msUntil = (iso: string, c: ServerClock, nowPerf: number): number =>
  Date.parse(iso) - serverNowMs(c, nowPerf);

/** "1:02:05", "01:05", "00:01" (seconds round up); null at or below 0. */
export function formatCountdown(ms: number): string | null {
  if (!(ms > 0)) return null;
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${two(m)}:${two(s)}`;
}

/**
 * A screen-reader cue fires once when the countdown crosses 5 minutes (interval over 10 minutes) and 1 minute
 * (interval of 10 minutes or more); never on the first reading.
 */
export function countdownCue(
  prevMs: number | null,
  ms: number,
  intervalMinutes: number,
): "5min" | "1min" | null {
  if (prevMs === null) return null;
  if (intervalMinutes >= 10 && prevMs > 60_000 && ms <= 60_000) return "1min";
  if (intervalMinutes > 10 && prevMs > 300_000 && ms <= 300_000) return "5min";
  return null;
}

const MONTH = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "numeric",
  month: "short",
});

/** "16:00" in UTC+7; "15 Dec, 16:00" when the UTC+7 day differs from the server's current day. */
export function drawTimeLabel(iso: string, serverMs: number): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  const time = checkinTime(iso);
  if (workDateUtc7(new Date(t)) === workDateUtc7(new Date(serverMs))) return time;
  return `${MONTH.format(new Date(t))}, ${time}`;
}
