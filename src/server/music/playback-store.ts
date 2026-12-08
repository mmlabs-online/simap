import "server-only";
import type { Playback } from "@/lib/music/playback";

/**
 * PRE-13: jukebox playback state lives in this process only (single instance, §8). No table, no audit row, never logged.
 * Every key starts with the org id (R6).
 */
export function createPlaybackStore() {
  const m = new Map<string, Playback>();
  const key = (org: string, room: string) => `${org}:${room}`;
  return {
    get: (org: string, room: string): Playback | undefined => m.get(key(org, room)),
    set(org: string, room: string, p: Playback): void {
      m.set(key(org, room), p);
    },
    /** Removes the state and returns the old one. */
    delete(org: string, room: string): Playback | undefined {
      const old = m.get(key(org, room));
      m.delete(key(org, room));
      return old;
    },
    size: () => m.size,
  };
}
export type PlaybackStore = ReturnType<typeof createPlaybackStore>;

/** Runs tasks of one key one after another and different keys concurrently; a failed task does not block the next. */
export function createRoomQueue() {
  const tails = new Map<string, Promise<unknown>>();
  return {
    run<T>(key: string, fn: () => Promise<T>): Promise<T> {
      const prev = tails.get(key) ?? Promise.resolve();
      const result = prev.then(fn, fn);
      const tail = result.then(
        () => undefined,
        () => undefined,
      );
      tails.set(key, tail);
      void tail.then(() => {
        if (tails.get(key) === tail) tails.delete(key);
      });
      return result;
    },
    size: () => tails.size,
  };
}
export type RoomQueue = ReturnType<typeof createRoomQueue>;

/** The per-room task key shared by jukebox and lounge work, so they never interleave for one room. */
export const keyOf = (org: string, room: string) => `${org}:${room}`;

export type PlaybackDeps = { store: PlaybackStore; queue: RoomQueue; now: () => number };

declare global {
  var __simapPlayback: PlaybackDeps | undefined;
}

/** The per-process state, kept on `globalThis` so every route bundle shares it. There is no timer. */
export function getPlayback(): PlaybackDeps {
  globalThis.__simapPlayback ??= {
    store: createPlaybackStore(),
    queue: createRoomQueue(),
    now: Date.now,
  };
  return globalThis.__simapPlayback;
}
