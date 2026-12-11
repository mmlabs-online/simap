"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  RESUME_VOLUME,
  clampVolume,
  listenView,
  loadVolume,
  toggledVolume,
  volumeGain,
  writeVolume,
  type ListenView,
} from "@/lib/music/listen";
import { finalGain, listenGain, listenerOf, type FootRect } from "@/lib/music/falloff";
import { playbackPlan } from "@/lib/music/sync";
import type { Tile } from "@/lib/sprites/walk-path";
import { createMusicPlayer, htmlAudioPort, type MusicPlayer, type PlayerStatus } from "./player";
import type { RoomMusicApi } from "./room-music-api";
import type { RoomMusicSnapshot } from "./useRoomMusic";

/** The per-browser volume (0 = off) with in-tab change notification (the key is global: not per org or room, D175). */
export function createListenStore(getStorage: () => Storage) {
  let value: number | null = null;
  const subs = new Set<() => void>();
  return {
    get(): number {
      value ??= loadVolume(getStorage);
      return value;
    },
    set(v: number) {
      value = clampVolume(v);
      writeVolume(getStorage, value);
      for (const f of subs) f();
    },
    subscribe(f: () => void) {
      subs.add(f);
      return () => void subs.delete(f);
    },
  };
}

export const listenStore = createListenStore(() => localStorage);

type GestureTarget = Pick<Document, "addEventListener" | "removeEventListener">;

/**
 * Runs `onGesture` once on the first click, tap or key anywhere on the page (capture phase) and removes itself. It
 * listens to `pointerup` because touch browsers grant user activation on release, not on `pointerdown`. Events from
 * inside the mute button (`data-music-toggle`) are skipped: its own click handler starts the audio.
 */
export function onFirstGesture(doc: GestureTarget, onGesture: () => void): () => void {
  const stop = () => {
    doc.removeEventListener("pointerup", handler, true);
    doc.removeEventListener("keydown", handler, true);
  };
  function handler(e?: Event) {
    const t = e?.target as { closest?: (s: string) => unknown } | null | undefined;
    if (t?.closest?.("[data-music-toggle]")) return;
    stop();
    onGesture();
  }
  doc.addEventListener("pointerup", handler, true);
  doc.addEventListener("keydown", handler, true);
  return stop;
}

/**
 * A volume change (slider or mute button): store it, set the gain first (so the first audio plays at the right level),
 * then start or stop listening on the 0 boundary. Raising from 0, or moving while waiting for a gesture, unlocks audio
 * (the change is the user gesture).
 */
export function changeVolume(i: {
  prev: number;
  next: number;
  /** Listening is on but audio still needs a gesture. */
  waiting: boolean;
  store: Pick<typeof listenStore, "set">;
  player: Pick<MusicPlayer, "setGain" | "setListening" | "unlock"> | null;
  gainAt: (v: number) => number;
  onUnlocked: () => void;
}) {
  const v = clampVolume(i.next);
  i.store.set(v);
  i.player?.setGain(i.gainAt(v));
  if (v > 0 !== i.prev > 0) i.player?.setListening(v > 0);
  if (v > 0 && (i.prev === 0 || i.waiting)) {
    i.player?.unlock();
    i.onUnlocked();
  }
}

/**
 * Listening for the shown room (PRE-13, D175). Off (volume 0) by default; the player is created per `[api, roomId]` and disposed on a
 * room change or unmount, so audio stops at once. Returns the view, the player status, the `volume`, `setVolume`,
 * `toggleMute` and `onListenerTile`.
 */
export function useMusicListening(
  api: RoomMusicApi,
  roomId: string | null,
  music: RoomMusicSnapshot | null,
  refresh: () => void,
  /** Checked in to the shown room: only then is a lounge heard (PRE-15). */
  hearLounge: boolean,
  /** The shown room's jukebox footprint in tiles (null: none placed or the map is not loaded for this room). */
  jukebox: FootRect | null,
) {
  const volume = useSyncExternalStore(listenStore.subscribe, listenStore.get, () => 0);
  const on = volume > 0;
  const [unlocked, setUnlocked] = useState(false);
  const [status, setStatus] = useState<PlayerStatus>("idle");
  const [player, setPlayer] = useState<MusicPlayer | null>(null);
  const source = music?.state.source ?? null;
  const latest = useRef({ refresh, player, roomId, steer: hearLounge, jukebox, source, volume });
  latest.current = { refresh, player, roomId, steer: hearLounge, jukebox, source, volume };
  const lastOn = useRef(RESUME_VOLUME);
  useEffect(() => {
    if (volume > 0) lastOn.current = volume;
  }, [volume]);
  // The own character's last reported tile (RoomMap), with the room it was reported for.
  const reportRef = useRef<{ roomId: string | null; tile: Tile | null } | null>(null);
  const baseGain = useCallback(() => {
    const l = latest.current;
    return gainFor({
      source: l.source,
      steer: l.steer,
      roomId: l.roomId,
      report: reportRef.current,
      rect: l.jukebox,
    });
  }, []);
  const pushGain = useCallback(() => {
    const l = latest.current;
    l.player?.setGain(finalGain(volumeGain(l.volume), baseGain()));
  }, [baseGain]);
  /** RoomMap reports where the own character is (per walk frame and at rest); `null`: steering with no position. */
  const onListenerTile = useCallback(
    (tile: Tile | null) => {
      reportRef.current = { roomId: latest.current.roomId, tile };
      pushGain();
    },
    [pushGain],
  );
  useEffect(() => {
    pushGain();
  }, [pushGain, player, hearLounge, jukebox, source, roomId, volume]);

  useEffect(() => {
    if (navigator.userActivation?.hasBeenActive) setUnlocked(true);
  }, []);

  useEffect(() => {
    if (roomId === null) return;
    const p = createMusicPlayer({
      fetchAudio: api.audio,
      createAudio: htmlAudioPort,
      urls: { create: (b) => URL.createObjectURL(b), revoke: (u) => URL.revokeObjectURL(u) },
      now: () => performance.now(),
      onStatus: setStatus,
      onTrackEnd: () => latest.current.refresh(),
      onStale: () => latest.current.refresh(),
    });
    setPlayer(p);
    return () => {
      p.dispose();
      setPlayer(null);
      setStatus("idle");
    };
  }, [api, roomId]);

  useEffect(() => {
    player?.setListening(on);
  }, [player, on]);
  useEffect(() => {
    player?.setState(
      music ? playbackPlan(music.state, hearLounge) : { kind: "silent" },
      music ? music.anchor : null,
    );
  }, [player, music, hearLounge]);

  const waiting = on && (!unlocked || status === "needs-gesture");
  useEffect(() => {
    if (!waiting) return;
    return onFirstGesture(document, () => {
      latest.current.player?.unlock();
      setUnlocked(true);
    });
  }, [waiting]);

  const view: ListenView = listenView({ on, unlocked: unlocked && status !== "needs-gesture" });
  const setVolume = useCallback(
    (next: number) =>
      changeVolume({
        prev: latest.current.volume,
        next,
        waiting,
        store: listenStore,
        player: latest.current.player,
        gainAt: (v) => finalGain(volumeGain(v), baseGain()),
        onUnlocked: () => setUnlocked(true),
      }),
    [waiting, baseGain],
  );
  const toggleMute = useCallback(
    () => setVolume(toggledVolume(latest.current.volume, lastOn.current)),
    [setVolume],
  );
  return { view, status, volume, setVolume, toggleMute, onListenerTile };
}

/** The volume for the current source, viewer and jukebox (PRE-14, PRE-15). */
export function gainFor(i: {
  source: string | null;
  steer: boolean;
  roomId: string | null;
  report: { roomId: string | null; tile: Tile | null } | null;
  rect: FootRect | null;
}): number {
  return listenGain({
    spatial: i.source === "jukebox",
    rect: i.rect,
    listener: listenerOf({ steer: i.steer, roomId: i.roomId, report: i.report }),
  });
}
