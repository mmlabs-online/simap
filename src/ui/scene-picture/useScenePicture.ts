"use client";

/**
 * Taking a scene picture (PRE-17) in the page: the countdown's timer, what cancels it, the finished PNGs and their URLs.
 * The session has no DOM of its own; the hook gives it the browser.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { flowReducer, IDLE, type FlowEvent, type FlowState } from "@/lib/scene-picture/flow";
import { pictureDate, pictureFileName } from "@/lib/scene-picture/text";
import { saveBlob } from "../dashboard/save-blob";
import type { SceneCastReader } from "../roomlayout/useSceneCast";
import { copyImage } from "./clipboard";
import { makePictures, paintArt, type Pictures } from "./compose";

export const TICK_MS = 1000;
export const FLASH_MS = 200;

/** The picture taken at the flash: its art is painted, its PNGs are made on request. */
export type Shot = {
  place: string | null;
  itemName: string;
  /** Left to right. */
  names: readonly string[];
  date: { label: string; iso: string };
  render: () => Promise<Pictures | null>;
};

export type Picture = Pick<Shot, "itemName" | "names" | "date"> & {
  blobs: Pictures;
  urls: { off: string; on: string };
};

export type SessionView = { state: FlowState; picture: Picture | null };

export type SessionDeps = {
  setTimer: (fn: () => void, ms: number) => number;
  clearTimer: (timer: number) => void;
  hidden: () => boolean;
  reduced: () => boolean;
  /** Reads the map and paints the art, at once; null when it cannot. */
  capture: () => Shot | null;
  createUrl: (blob: Blob) => string;
  revokeUrl: (url: string) => void;
};

export type PictureSession = ReturnType<typeof createPictureSession>;

export function createPictureSession(deps: SessionDeps) {
  let view: SessionView = { state: IDLE, picture: null };
  let shot: Shot | null = null;
  let timer: number | null = null;
  // Bumped whenever the picture is thrown away, so a late answer about an older one is ignored.
  let generation = 0;
  const listeners = new Set<() => void>();

  const publish = (next: SessionView) => {
    view = next;
    for (const l of listeners) l();
  };
  const stopTimer = () => {
    if (timer !== null) deps.clearTimer(timer);
    timer = null;
  };
  const wait = (fn: () => void, ms: number) => {
    stopTimer();
    timer = deps.setTimer(() => {
      timer = null;
      fn();
    }, ms);
  };
  const discard = () => {
    generation += 1;
    shot = null;
    if (!view.picture) return;
    deps.revokeUrl(view.picture.urls.off);
    deps.revokeUrl(view.picture.urls.on);
    publish({ ...view, picture: null });
  };

  const dispatch = (event: FlowEvent) => {
    const before = view.state;
    const state = flowReducer(before, event);
    if (state === before) return;
    publish({ ...view, state });
    const { kind } = state.flow;
    // Idle keeps nothing; a countdown after a preview (Retake) throws that picture away.
    if (kind === "idle" || (kind === "countdown" && before.flow.kind !== "countdown")) {
      stopTimer();
      discard();
    }
  };

  const make = () => {
    const taken = shot;
    if (!taken) return dispatch({ type: "failed" });
    const mine = generation;
    const done = (blobs: Pictures | null) => {
      if (mine !== generation) return;
      if (!blobs) return dispatch({ type: "failed" });
      const urls = { off: deps.createUrl(blobs.off), on: deps.createUrl(blobs.on) };
      const { itemName, names, date } = taken;
      publish({ ...view, picture: { itemName, names, date, blobs, urls } });
      dispatch({ type: "made" });
    };
    taken.render().then(done, () => done(null));
  };

  const tick = () => {
    const { flow } = view.state;
    if (flow.kind !== "countdown") return;
    // The event of a tab going hidden may not have arrived.
    if (deps.hidden()) return dispatch({ type: "hidden" });
    if (flow.step > 1) {
      dispatch({ type: "tick" });
      return wait(tick, TICK_MS);
    }
    const taken = deps.capture();
    // The map may know before the page does that the place is gone.
    if (taken && taken.place !== flow.place) return dispatch({ type: "cancel" });
    dispatch({ type: "tick" });
    shot = taken;
    if (deps.reduced()) dispatch({ type: "flashed" });
    else wait(() => dispatch({ type: "flashed" }), FLASH_MS);
    make();
  };

  return {
    getView: () => view,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setPlace: (place: string | null) => dispatch({ type: "place", place }),
    /** Take photo, or Retake. */
    start: () => {
      if (deps.hidden()) return;
      const before = view.state;
      dispatch({ type: "start" });
      if (view.state !== before) wait(tick, TICK_MS);
    },
    cancel: () => dispatch({ type: "cancel" }),
    hide: () => dispatch({ type: "hidden" }),
    close: () => dispatch({ type: "close" }),
    setNames: (on: boolean) => dispatch({ type: "names", on }),
    /** The frozen art again if there is any, else the map is read again (only on a place). */
    retry: () => {
      const { flow, place } = view.state;
      if (flow.kind !== "preview" || flow.status !== "failed") return;
      dispatch({ type: "retry" });
      shot ??= place === null ? null : deps.capture();
      make();
    },
    copy: async (write: (blob: Blob) => Promise<"ok" | "failed">) => {
      const { flow } = view.state;
      const { picture } = view;
      if (flow.kind !== "preview" || !picture) return;
      const mine = generation;
      const result = await write(flow.names ? picture.blobs.on : picture.blobs.off);
      const now = view.state.flow;
      // The answer is about the picture that was copied, with or without names.
      if (mine === generation && now.kind === "preview" && now.names === flow.names)
        dispatch({ type: "copied", ok: result === "ok" });
    },
    /** The page is going: no timer, no late picture, no URL left. */
    reset: () => {
      stopTimer();
      discard();
      publish({ state: { ...IDLE, place: view.state.place }, picture: null });
    },
  };
}

function browserDeps(reader: { current: SceneCastReader | null }): SessionDeps {
  return {
    setTimer: (fn, ms) => window.setTimeout(fn, ms),
    clearTimer: (t) => window.clearTimeout(t),
    hidden: () => document.hidden,
    reduced: () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    capture: () => {
      const cast = reader.current?.();
      const art = cast && paintArt(cast);
      if (!cast || !art) return null;
      const date = pictureDate(Date.now());
      return {
        place: cast.place,
        itemName: cast.itemName,
        names: cast.members.map((m) => m.name),
        date,
        render: () => makePictures(art, date.label),
      };
    },
    createUrl: (blob) => URL.createObjectURL(blob),
    revokeUrl: (url) => URL.revokeObjectURL(url),
  };
}

export const downloadPicture = (picture: Picture, names: boolean): void =>
  saveBlob(
    names ? picture.blobs.on : picture.blobs.off,
    pictureFileName(picture.itemName, picture.date.iso),
  );

export type ScenePicture = {
  view: SessionView;
  session: Omit<PictureSession, "getView" | "subscribe" | "copy" | "reset">;
  /** The state is a countdown or its flash: the button reads Cancel. */
  counting: boolean;
  copy: () => void;
  download: () => void;
  /** For the map: `presenceView.sceneCast` and `presenceView.onScenePlace`. */
  sceneCast: { current: SceneCastReader | null };
  onScenePlace: (place: string | null) => void;
};

export function useScenePicture(): ScenePicture {
  const reader = useRef<SceneCastReader | null>(null);
  const [session] = useState(() => createPictureSession(browserDeps(reader)));
  const view = useSyncExternalStore(session.subscribe, session.getView, session.getView);
  const { flow } = view.state;
  const counting = flow.kind === "countdown" || (flow.kind === "preview" && flow.flash);

  useEffect(() => {
    if (!counting) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") session.cancel();
    };
    const onVisibility = () => {
      if (document.hidden) session.hide();
    };
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [counting, session]);
  useEffect(() => () => session.reset(), [session]);

  return {
    view,
    session,
    counting,
    copy: () => void session.copy(copyImage),
    download: () => {
      if (view.picture && flow.kind === "preview") downloadPicture(view.picture, flow.names);
    },
    sceneCast: reader,
    onScenePlace: session.setPlace,
  };
}
