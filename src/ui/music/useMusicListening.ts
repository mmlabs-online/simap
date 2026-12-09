"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { listenView, readListening, writeListening, type ListenView } from "@/lib/music/listen";
import { listenGain, listenerOf, type FootRect } from "@/lib/music/falloff";
import { playbackPlan } from "@/lib/music/sync";
import type { Tile } from "@/lib/sprites/walk-path";
import { createMusicPlayer, htmlAudioPort, type MusicPlayer, type PlayerStatus } from "./player";
import type { RoomMusicApi } from "./room-music-api";
import type { RoomMusicSnapshot } from "./useRoomMusic";

/** The per-browser mute choice with in-tab change notification (the key is global: not per org or room, D173). */
export function createListenStore(getStorage: () => Storage) {
  let value: boolean | null = null;
  const subs = new Set<() => void>();
  return {
    get(): boolean {
      value ??= readListening(getStorage);
      return value;
    },
    set(on: boolean) {
      value = on;
      writeListening(getStorage, on);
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
 * Runs `onGesture` once on the first click or key anywhere on the page (capture phase) and removes itself. Events from
 * inside the mute button (`data-music-toggle`) are skipped: its own click handler starts the audio.
 */
export function onFirstGesture(doc: GestureTarget, onGesture: () => void): () => void {
  const stop = () => {
    doc.removeEventListener("pointerdown", handler, true);
    doc.removeEventListener("keydown", handler, true);
  };
  function handler(e?: Event) {
    const t = e?.target as { closest?: (s: string) => unknown } | null | undefined;
    if (t?.closest?.("[data-music-toggle]")) return;
    stop();
    onGesture();
  }
  doc.addEventListener("pointerdown", handler, true);
  doc.addEventListener("keydown", handler, true);
  return stop;
}

/** The mute button click: store the choice, then (inside the click, so the browser allows audio) start or stop. */
export function toggleListening(i: {
  on: boolean;
  /** The button's view: while `needs-gesture` a click starts audio and keeps listening on. */
  view: ListenView;
  store: Pick<typeof listenStore, "set">;
  player: Pick<MusicPlayer, "setListening" | "unlock"> | null;
  onUnlocked: () => void;
}) {
  if (i.on && i.view === "needs-gesture") {
    i.player?.unlock();
    i.onUnlocked();
    return;
  }
  const next = !i.on;
  i.store.set(next);
  i.player?.setListening(next);
  if (next) {
    i.player?.unlock();
    i.onUnlocked();
  }
}

/**
 * Listening for the shown room (PRE-13). Off by default; the player is created per `[api, roomId]` and disposed on a
 * room change or unmount, so audio stops at once. Returns the button's view, the player status and `toggle`.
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
  const on = useSyncExternalStore(listenStore.subscribe, listenStore.get, () => false);
  const [unlocked, setUnlocked] = useState(false);
  const [status, setStatus] = useState<PlayerStatus>("idle");
  const [player, setPlayer] = useState<MusicPlayer | null>(null);
  const source = music?.state.source ?? null;
  const latest = useRef({ refresh, player, roomId, steer: hearLounge, jukebox, source });
  latest.current = { refresh, player, roomId, steer: hearLounge, jukebox, source };
  // The own character's last reported tile (RoomMap), with the room it was reported for.
  const reportRef = useRef<{ roomId: string | null; tile: Tile | null } | null>(null);
  const pushGain = useCallback(() => {
    const l = latest.current;
    l.player?.setGain(
      gainFor({
        source: l.source,
        steer: l.steer,
        roomId: l.roomId,
        report: reportRef.current,
        rect: l.jukebox,
      }),
    );
  }, []);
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
  }, [pushGain, player, hearLounge, jukebox, source, roomId]);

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
  const toggle = useCallback(
    () =>
      toggleListening({
        on,
        view,
        store: listenStore,
        player: latest.current.player,
        onUnlocked: () => setUnlocked(true),
      }),
    [on, view],
  );
  return { view, status, toggle, onListenerTile };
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
