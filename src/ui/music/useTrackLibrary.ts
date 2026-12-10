"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { MusicLibraryDto, MusicLibraryTrackDto } from "@/lib/music/types";
import type { MusicApi } from "./music-api";

export type TrackLibraryStatus = "idle" | "loading" | "ready" | "error";

/**
 * The track library read once on demand. Nothing is fetched until `load()` is first called; `reload()` reads again
 * (e.g. after a `track_hidden` refusal). Shared by the jukebox panel and the lounge queue.
 */
export function useTrackLibrary(api: Pick<MusicApi, "load">) {
  const [status, setStatus] = useState<TrackLibraryStatus>("idle");
  const [tracks, setTracks] = useState<MusicLibraryTrackDto[]>([]);
  const [memberQuota, setMemberQuota] = useState<MusicLibraryDto["memberQuota"] | null>(null);
  const started = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const read = useCallback(async () => {
    setStatus("loading");
    const r = await api.load();
    if (!alive.current) return;
    if (r.ok) {
      setTracks(r.value.tracks);
      setMemberQuota(r.value.memberQuota ?? null);
      setStatus("ready");
    } else {
      setStatus("error");
    }
  }, [api]);

  const load = useCallback(() => {
    if (started.current) return;
    started.current = true;
    void read();
  }, [read]);
  const reload = useCallback(() => {
    started.current = true;
    void read();
  }, [read]);

  return { status, tracks, memberQuota, load, reload };
}
