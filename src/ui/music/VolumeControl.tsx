import { VOLUME_STEP, volumeIcon, type ListenView } from "@/lib/music/listen";
import { Icon } from "../Icon";
import { musicCopy } from "../copy/music";
import type { PlayerStatus } from "./player";

const copy = musicCopy.listen;

/**
 * The map's volume control (PRE-13, D175): a mute icon button, a native range input (0 = off) and the value as text.
 * The state shows by icon shape and text, never by colour alone (D98). Only the icon button carries
 * `data-music-toggle`; the slider's own change handler counts as the user gesture.
 */
export function VolumeControl({
  volume,
  view,
  status = "idle",
  onVolume,
  onToggleMute,
}: {
  volume: number;
  view: ListenView;
  status?: PlayerStatus;
  onVolume: (v: number) => void;
  onToggleMute: () => void;
}) {
  const muteName = volume > 0 ? copy.mute : copy.unmute;
  const valueText = copy.valueText(volume);
  return (
    <div className="flex flex-col items-end gap-1">
      <div
        title={volume > 0 && status === "unavailable" ? copy.unavailable : undefined}
        className="inline-flex min-h-11 items-center gap-1 rounded-md border border-border bg-surface pr-2 shadow-sm"
      >
        <button
          type="button"
          data-music-toggle
          aria-label={muteName}
          title={muteName}
          onClick={onToggleMute}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-text-primary hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-workspace-action"
        >
          <Icon name={volumeIcon(volume)} />
        </button>
        <input
          type="range"
          min={0}
          max={100}
          step={VOLUME_STEP}
          value={volume}
          aria-label={copy.volumeLabel}
          aria-valuetext={valueText}
          onChange={(e) => onVolume(Number(e.currentTarget.value))}
          className="h-11 w-28 cursor-pointer accent-workspace-action focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-workspace-action"
        />
        <span
          aria-hidden
          className="w-10 text-right text-label font-semibold tabular-nums text-text-primary"
        >
          {valueText}
        </span>
      </div>
      {view === "needs-gesture" && (
        <p role="status" className="max-w-56 text-label font-semibold text-text-primary">
          {copy.clickToListen}
        </p>
      )}
    </div>
  );
}
