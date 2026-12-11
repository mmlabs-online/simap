import type { JukeboxTrackDto, MusicStateDto } from "./types";

// Jukebox playback model (PRE-13, PRE-14): pure functions over an in-memory state. A track end needs no timer: every
// read or write moves the state past ended tracks by their stored durations (`advance`).

export type PlaylistItem = { trackId: string; durationMs: number };

/** `list` is the playlist snapshot of the last read or write: time that passed counts against the order that applied. */
export type Playback =
  | { status: "playing"; trackId: string; startedAtMs: number; list: PlaylistItem[] }
  | { status: "paused"; trackId: string; pausedOffsetMs: number; list: PlaylistItem[] }
  | { status: "stopped"; resumeTrackId: string | null };

export type Control =
  | { kind: "play" }
  | { kind: "pause" }
  | { kind: "skip"; trackId: string }
  | { kind: "pick"; currentTrackId: string | null; trackId: string };

export type RoomFacts = { disabled: boolean; hasJukebox: boolean };

export type DecideResult =
  | { ok: true; next: Playback; changed: boolean }
  | { ok: false; code: "playlist_empty" | "not_found" };

export const STOPPED: Playback = { status: "stopped", resumeTrackId: null };

const active = (p: Playback): p is Exclude<Playback, { status: "stopped" }> =>
  p.status !== "stopped";

/** A playing state moved past every ended track; a paused or stopped state is returned as is. */
export function advance(p: Playback, now: number): Playback {
  if (p.status !== "playing") return p;
  const idx = p.list.findIndex((x) => x.trackId === p.trackId);
  if (idx < 0) return p;
  const elapsed = Math.max(0, now - p.startedAtMs);
  if (elapsed < p.list[idx]!.durationMs) return p;
  const total = p.list.reduce((n, x) => n + x.durationMs, 0);
  let rem = (elapsed - p.list[idx]!.durationMs) % total;
  const n = p.list.length;
  for (let k = 1; k <= n; k++) {
    const item = p.list[(idx + k) % n]!;
    if (rem < item.durationMs) {
      return { ...p, trackId: item.trackId, startedAtMs: now - rem };
    }
    rem -= item.durationMs;
  }
  return p;
}

const stoppedFrom = (p: Playback): Playback => ({
  status: "stopped",
  resumeTrackId: p.status === "stopped" ? p.resumeTrackId : p.trackId,
});

const start = (trackId: string, list: PlaylistItem[], now: number): Playback => ({
  status: "playing",
  trackId,
  startedAtMs: now,
  list,
});

/** The entry after `trackId` in `list` (wraps); the same entry for a one-track list. */
const nextAfter = (list: PlaylistItem[], trackId: string): PlaylistItem | undefined =>
  list[(list.findIndex((x) => x.trackId === trackId) + 1) % list.length];

/**
 * Brings a stored state in line with the room as it is now. `signal` is true only for a structural change (stopped,
 * or the track moved on because it left the playlist); a plain track end is computed by every client and never signals.
 */
export function reconcile(
  p: Playback,
  fresh: PlaylistItem[],
  room: RoomFacts,
  now: number,
): { next: Playback; signal: boolean } {
  if (p.status === "stopped") return { next: p, signal: false };
  if (fresh.length === 0 || !room.hasJukebox || room.disabled) {
    return { next: stoppedFrom(p), signal: true };
  }
  const a = advance(p, now) as Exclude<Playback, { status: "stopped" }>;
  if (fresh.some((x) => x.trackId === a.trackId))
    return { next: { ...a, list: fresh }, signal: false };
  const inFresh = (id: string) => fresh.some((x) => x.trackId === id);
  const at = a.list.findIndex((x) => x.trackId === a.trackId);
  let id = fresh[0]!.trackId;
  for (let k = 1; k <= a.list.length; k++) {
    const cand = a.list[(at + k) % a.list.length]!.trackId;
    if (inFresh(cand)) {
      id = cand;
      break;
    }
  }
  return {
    next:
      a.status === "playing"
        ? start(id, fresh, now)
        : { status: "paused", trackId: id, pausedOffsetMs: 0, list: fresh },
    signal: true,
  };
}

/** Applies a control to a reconciled state. A no-op returns the state with `changed: false`. */
export function decide(p: Playback, fresh: PlaylistItem[], c: Control, now: number): DecideResult {
  const same = { ok: true, next: p, changed: false } as const;
  switch (c.kind) {
    case "play": {
      if (p.status === "playing") return same;
      if (p.status === "paused") {
        return {
          ok: true,
          next: start(p.trackId, p.list, now - p.pausedOffsetMs),
          changed: true,
        };
      }
      if (fresh.length === 0) return { ok: false, code: "playlist_empty" };
      const resume = fresh.find((x) => x.trackId === p.resumeTrackId) ?? fresh[0]!;
      return { ok: true, next: start(resume.trackId, fresh, now), changed: true };
    }
    case "pause":
      if (p.status !== "playing") return same;
      return {
        ok: true,
        next: {
          status: "paused",
          trackId: p.trackId,
          pausedOffsetMs: Math.max(0, now - p.startedAtMs),
          list: p.list,
        },
        changed: true,
      };
    case "skip": {
      if (!active(p) || p.trackId !== c.trackId) return same;
      const n = nextAfter(p.list, p.trackId)!;
      return {
        ok: true,
        next:
          p.status === "playing"
            ? start(n.trackId, p.list, now)
            : { ...p, trackId: n.trackId, pausedOffsetMs: 0 },
        changed: true,
      };
    }
    case "pick": {
      const current = active(p) ? p.trackId : null;
      if (c.currentTrackId !== current) return same;
      if (!fresh.some((x) => x.trackId === c.trackId)) return { ok: false, code: "not_found" };
      if (c.trackId === current) return same;
      return { ok: true, next: start(c.trackId, fresh, now), changed: true };
    }
  }
}

/** The read body (PRE-13): source kind, current track, start or paused offset, the server's time and the playlist. */
export function toMusicState(
  roomId: string,
  p: Playback,
  tracks: JukeboxTrackDto[],
  hasJukebox: boolean,
  now: number,
): MusicStateDto {
  const track = p.status === "stopped" ? null : (tracks.find((t) => t.id === p.trackId) ?? null);
  return {
    roomId,
    source: "jukebox",
    hasJukebox,
    status: track ? p.status : "stopped",
    track,
    startedAtMs: track && p.status === "playing" ? p.startedAtMs : null,
    pausedOffsetMs: track && p.status === "paused" ? p.pausedOffsetMs : null,
    serverTimeMs: now,
    playlist: tracks,
    queue: [],
  };
}
