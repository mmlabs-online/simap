import type { ListenView } from "@/lib/music/listen";
import { Icon } from "../Icon";
import { musicCopy } from "../copy/music";
import type { PlayerStatus } from "./player";

const copy = musicCopy.listen;

/**
 * The map's mute button (PRE-13): a native toggle button with a speaker icon, the name "Music" and `aria-pressed`.
 * The state shows by icon shape and text, never by colour alone (D98).
 */
export function MuteButton({
  view,
  status = "idle",
  onToggle,
}: {
  view: ListenView;
  status?: PlayerStatus;
  onToggle: () => void;
}) {
  const waiting = view === "needs-gesture";
  const title =
    view !== "off" && status === "unavailable"
      ? copy.unavailable
      : view === "off"
        ? copy.titleOff
        : copy.titleOn;
  return (
    <button
      type="button"
      data-music-toggle
      aria-pressed={view !== "off"}
      title={title}
      onClick={onToggle}
      className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-md border border-border bg-surface px-3 text-label font-semibold text-text-primary shadow-sm hover:border-border-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-workspace-action"
    >
      <Icon name={view === "off" ? "volume_off" : "volume_up"} />
      <span>{waiting ? copy.clickToListen : copy.button}</span>
    </button>
  );
}
