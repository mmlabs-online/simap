import type { DrawList } from "@/lib/sprites/placement";
import type { Zoom } from "@/lib/sprites/layout";
import { screenRect } from "@/lib/sprites/zoom";
import { musicCopy } from "../copy/music";

type Props = {
  list: DrawList;
  zoom: Zoom;
  playing: boolean;
  onOpen: () => void;
};

/** One button over the placed jukebox on the check-in map (PRE-14); Enter and Space follow the native click. */
export function JukeboxOverlay({ list, zoom, playing, onOpen }: Props) {
  if (!list.jukebox) return null;
  const r = screenRect(list.jukebox, list.bounds, zoom);
  return (
    <button
      type="button"
      data-map-jukebox=""
      aria-haspopup="dialog"
      aria-label={playing ? musicCopy.jukebox.playingLabel : musicCopy.jukebox.label}
      onClick={onOpen}
      className="absolute cursor-pointer rounded-sm hover:outline-2 hover:outline-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pixel-primary"
      style={{ left: r.left, top: r.top, width: r.width, height: r.height }}
    />
  );
}
