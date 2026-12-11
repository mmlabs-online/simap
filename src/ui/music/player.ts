import { expectedOffsetMs, syncAction, type Anchor, type PlaybackPlan } from "@/lib/music/sync";
import { createGainRoute, sharedAudioContext } from "./gain-route";
import type { RoomMusicResult } from "./room-music-api";

/** What the listener hears: `needs-gesture` means the browser blocked playback until a click or key. */
export type PlayerStatus =
  | "idle"
  | "loading"
  | "playing"
  | "paused"
  | "needs-gesture"
  | "unavailable";

/** The slice of an audio element the player uses (jsdom has no working `play()`, so tests pass a fake). */
export type AudioPort = {
  src: string;
  currentTime: number;
  play(): Promise<void>;
  pause(): void;
  load(): void;
  /** Pause and drop the source. */
  clear(): void;
  onEnded(fn: () => void): void;
  onError(fn: () => void): void;
  /** The listening volume 0..1 (distance falloff); a gain node where the browser allows it. */
  setGain?(g: number): void;
  /** Call synchronously inside a click or key handler: starts the shared audio context (iOS). */
  resume?(): void;
  /** Release the audio graph of this element. */
  detach?(): void;
};

export type PlayerPorts = {
  fetchAudio: (trackId: string, signal: AbortSignal) => Promise<RoomMusicResult<Blob>>;
  createAudio: () => AudioPort;
  urls: { create: (blob: Blob) => string; revoke: (url: string) => void };
  now: () => number;
  onStatus: (status: PlayerStatus) => void;
  /** The track ended on this client: read the room state again. */
  onTrackEnd: () => void;
  /** The audio could not be loaded or played: read the room state again once. */
  onStale: () => void;
};

/** The drift check period while playing (the check also runs on every state answer). */
export const DRIFT_CHECK_MS = 5000;

/** The most often a gain change is sent to the port (about 10 Hz). */
export const GAIN_INTERVAL_MS = 100;

/** A gain change smaller than this is not sent. */
const GAIN_DEAD_BAND = 0.005;

/** The browser's audio element as an `AudioPort`. */
export function htmlAudioPort(): AudioPort {
  const a = new Audio();
  a.preload = "auto";
  const route = createGainRoute(a, sharedAudioContext);
  return {
    get src() {
      return a.src;
    },
    set src(v: string) {
      a.src = v;
    },
    get currentTime() {
      return a.currentTime;
    },
    set currentTime(v: number) {
      a.currentTime = v;
    },
    play: () => {
      route.ensureRunning();
      return a.play();
    },
    setGain: route.setGain,
    resume: route.resume,
    detach: route.detach,
    pause: () => a.pause(),
    load: () => a.load(),
    clear: () => {
      a.pause();
      a.removeAttribute("src");
      a.load();
    },
    onEnded: (fn) => {
      a.onended = fn;
    },
    onError: (fn) => {
      a.onerror = fn;
    },
  };
}

/**
 * Plays the shown room's current track from one audio element (PRE-13). Framework-free. Off means nothing is fetched
 * or played. A hidden tab is not handled here: it keeps playing. `dispose` stops everything at once.
 */
export function createMusicPlayer(p: PlayerPorts) {
  let audio: AudioPort | null = null;
  let listening = false;
  let plan: PlaybackPlan = { kind: "silent" };
  let anchor: Anchor | null = null;
  let loaded: { trackId: string; url: string } | null = null;
  let loadingId: string | null = null;
  // The track that failed to load or play: not retried until another track, setListening or unlock() (one re-read).
  let failedId: string | null = null;
  let controller: AbortController | null = null;
  let token = 0;
  let playingNow = false;
  let lastSeekPerf = -Infinity;
  let endedFor: number | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let status: PlayerStatus = "idle";
  let disposed = false;
  let gain = 1;
  let sentGain = NaN;
  let lastGainAt = -Infinity;
  let gainTimer: ReturnType<typeof setTimeout> | null = null;

  const clearGainTimer = () => {
    if (gainTimer !== null) clearTimeout(gainTimer);
    gainTimer = null;
  };
  const sendGain = () => {
    clearGainTimer();
    sentGain = gain;
    lastGainAt = p.now();
    audio?.setGain?.(gain);
  };

  const setStatus = (s: PlayerStatus) => {
    if (s === status) return;
    status = s;
    p.onStatus(s);
  };
  const stopTimer = () => {
    if (timer !== null) clearInterval(timer);
    timer = null;
  };
  const element = (): AudioPort => {
    if (audio) return audio;
    const a = p.createAudio();
    a.setGain?.(gain);
    a.onEnded(() => {
      playingNow = false;
      if (!disposed && listening) p.onTrackEnd();
    });
    a.onError(() => {
      if (!audio || loaded === null) return;
      playingNow = false;
      failedId = loaded.trackId;
      setStatus("unavailable");
      p.onStale();
    });
    audio = a;
    return a;
  };

  /** Stops everything: no fetch, no sound, no URL. */
  function release() {
    token += 1;
    controller?.abort();
    controller = null;
    loadingId = null;
    stopTimer();
    playingNow = false;
    if (audio) audio.clear();
    if (loaded) p.urls.revoke(loaded.url);
    loaded = null;
    endedFor = null;
  }

  function startLoad(trackId: string) {
    token += 1;
    const mine = token;
    controller?.abort();
    if (loaded) {
      audio?.clear();
      p.urls.revoke(loaded.url);
      loaded = null;
    }
    stopTimer();
    playingNow = false;
    controller = new AbortController();
    loadingId = trackId;
    setStatus("loading");
    void p.fetchAudio(trackId, controller.signal).then((r) => {
      if (mine !== token) return;
      loadingId = null;
      if (!r.ok) {
        if (r.code === "cancelled") return;
        failedId = trackId;
        setStatus("unavailable");
        p.onStale();
        return;
      }
      const a = element();
      const url = p.urls.create(r.value);
      a.src = url;
      loaded = { trackId, url };
      lastSeekPerf = -Infinity;
      // The offset is computed now, after the download, not when the state arrived (OQ-152).
      if (plan.kind === "playing" && anchor) {
        a.currentTime = Math.max(0, expectedOffsetMs(anchor, p.now())) / 1000;
      } else if (plan.kind === "paused") {
        a.currentTime = plan.offsetMs / 1000;
      }
      apply();
    });
  }

  function play(a: AudioPort) {
    playingNow = true;
    a.play().then(
      () => {
        if (!disposed && playingNow && listening) {
          setStatus("playing");
          timer ??= setInterval(apply, DRIFT_CHECK_MS);
        }
      },
      (e: unknown) => {
        playingNow = false;
        if ((e as { name?: string } | null)?.name === "NotAllowedError") {
          setStatus("needs-gesture");
        } else {
          failedId = loaded?.trackId ?? null;
          setStatus("unavailable");
          p.onStale();
        }
      },
    );
  }

  function apply() {
    if (disposed) return;
    if (!listening || plan.kind === "silent") {
      release();
      setStatus("idle");
      return;
    }
    const trackId = plan.track.id;
    if (failedId !== null && failedId !== trackId) failedId = null;
    if (failedId === trackId) {
      stopTimer();
      playingNow = false;
      setStatus("unavailable");
      return;
    }
    if (loaded?.trackId !== trackId) {
      if (loadingId !== trackId) startLoad(trackId);
      return;
    }
    const a = element();
    if (plan.kind === "paused") {
      stopTimer();
      playingNow = false;
      a.pause();
      a.currentTime = plan.offsetMs / 1000;
      setStatus("paused");
      return;
    }
    if (!anchor) return;
    const nowPerf = p.now();
    const expectedMs = expectedOffsetMs(anchor, nowPerf);
    const action = syncAction({
      expectedMs,
      actualMs: a.currentTime * 1000,
      durationMs: plan.track.durationMs,
      nowPerf,
      lastSeekPerf,
    });
    if (action === "ended") {
      a.pause();
      playingNow = false;
      if (endedFor !== anchor.zeroAtPerf) {
        endedFor = anchor.zeroAtPerf;
        p.onTrackEnd();
      }
      return;
    }
    endedFor = null;
    if (action === "seek") {
      a.currentTime = expectedMs / 1000;
      lastSeekPerf = nowPerf;
    }
    if (!playingNow) play(a);
  }

  return {
    /** The plan and anchor of the shown room's latest state. */
    setState(next: PlaybackPlan, nextAnchor: Anchor | null) {
      plan = next;
      anchor = nextAnchor;
      apply();
    },
    setListening(on: boolean) {
      listening = on;
      failedId = null;
      apply();
    },
    /** Call synchronously inside a click or key handler: it lets the element play (Safari) and retries a blocked play. */
    unlock() {
      if (disposed) return;
      failedId = null;
      if (listening) element().resume?.();
      if (listening && loaded === null) {
        const a = element();
        a.load();
        a.play().catch(() => {});
      }
      apply();
    },
    /**
     * The listening volume 0..1. Throttled to about 10 Hz (the last value always lands); gain 0 keeps playing, so the
     * sync check still runs while silent.
     */
    setGain(g: number) {
      gain = Number.isNaN(g) ? 0 : Math.min(1, Math.max(0, g));
      if (Math.abs(gain - sentGain) < GAIN_DEAD_BAND) {
        clearGainTimer();
        return;
      }
      const wait = GAIN_INTERVAL_MS - (p.now() - lastGainAt);
      if (wait <= 0) sendGain();
      else if (gainTimer === null) gainTimer = setTimeout(sendGain, wait);
    },
    dispose() {
      disposed = true;
      clearGainTimer();
      release();
      audio?.detach?.();
      audio = null;
    },
  };
}

export type MusicPlayer = ReturnType<typeof createMusicPlayer>;
