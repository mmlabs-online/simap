import { msUntilNextWorkDate } from "@/lib/presence/work-date";
import type { JukeboxTrackDto, MusicStateDto } from "./types";

// Synced listening maths (PRE-13 Sync target). Pure: no DOM, no wall clock. Only the server's own difference
// (`serverTimeMs - startedAtMs`) crosses clocks, so client clock skew cancels. All `*Perf` values are `performance.now()`.

/** A client that drifts further than this seeks back to the computed offset. */
export const SEEK_THRESHOLD_MS = 500;
/** At most one seek per this period, so a slow decoder cannot loop. */
export const SEEK_COOLDOWN_MS = 3000;
/** The round trip counted into the offset is clamped to this. */
export const RTT_MAX_MS = 2000;
/** The track-end re-read waits this long past the computed end. */
export const TRACK_END_MARGIN_MS = 250;

export type PlaybackPlan =
  | { kind: "silent" }
  | { kind: "paused"; track: JukeboxTrackDto; offsetMs: number }
  | { kind: "playing"; track: JukeboxTrackDto };

/**
 * What this client should do for a music state. A stopped room and an unknown source are silent; a lounge is silent
 * unless `hearLounge` (the member is checked in to it, PRE-15).
 */
export function playbackPlan(dto: MusicStateDto, hearLounge = false): PlaybackPlan {
  const heard = dto.source === "lounge" ? hearLounge : (dto.source as string) === "jukebox";
  if (!heard || dto.status === "stopped" || dto.track === null) {
    return { kind: "silent" };
  }
  if (dto.status === "paused") {
    return { kind: "paused", track: dto.track, offsetMs: dto.pausedOffsetMs ?? 0 };
  }
  return { kind: "playing", track: dto.track };
}

/** The local time (perf) at which offset 0 of the track played. */
export type Anchor = { zeroAtPerf: number };

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function anchorFrom(i: {
  startedAtMs: number;
  serverTimeMs: number;
  sentAtPerf: number;
  receivedAtPerf: number;
}): Anchor {
  const rtt = clamp(i.receivedAtPerf - i.sentAtPerf, 0, RTT_MAX_MS);
  const elapsed = i.serverTimeMs + rtt / 2 - i.startedAtMs;
  return { zeroAtPerf: i.receivedAtPerf - elapsed };
}

export const expectedOffsetMs = (anchor: Anchor, nowPerf: number): number =>
  nowPerf - anchor.zeroAtPerf;

export type SyncAction = "none" | "seek" | "ended";

export function syncAction(i: {
  expectedMs: number;
  actualMs: number;
  durationMs: number;
  nowPerf: number;
  lastSeekPerf: number;
}): SyncAction {
  if (i.expectedMs >= i.durationMs) return "ended";
  if (
    Math.abs(i.expectedMs - i.actualMs) > SEEK_THRESHOLD_MS &&
    i.nowPerf - i.lastSeekPerf >= SEEK_COOLDOWN_MS
  ) {
    return "seek";
  }
  return "none";
}

/** Milliseconds from now to the track-end re-read: the remaining time plus a margin, never negative. */
export function trackEndDelayMs(anchor: Anchor, durationMs: number, nowPerf: number): number {
  return Math.max(0, durationMs - expectedOffsetMs(anchor, nowPerf)) + TRACK_END_MARGIN_MS;
}

/** Milliseconds from the server's now to the next UTC+7 midnight (a lounge queue empties then, PRE-15) plus a margin. */
export function dayEndDelayMs(serverTimeMs: number): number {
  return msUntilNextWorkDate(new Date(serverTimeMs)) + TRACK_END_MARGIN_MS;
}
