import type { MusicStateDto } from "@/lib/music/types";
import { musicCopy } from "../copy/music";

/** The "now playing" line over the map (PRE-13): title, artist, playing or paused. Nothing without a track. */
export function NowPlaying({ state }: { state: MusicStateDto | null }) {
  if (!state || !state.track || state.status === "stopped") return null;
  const text = musicCopy.listen.nowPlaying(state.track.title, state.track.artist, state.status);
  return (
    <p
      role="status"
      title={text}
      className="pointer-events-none max-w-56 truncate rounded-md bg-surface px-2 py-1 text-label text-text-primary shadow-sm"
    >
      {text}
    </p>
  );
}
