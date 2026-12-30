import type { MuteButtonState } from "@/lib/chat/mute-view";
import { Icon } from "../Icon";
import { chatCopy } from "../copy/chat";

/**
 * The mute button after an author's name, the size of the inline Gift button. Unavailable it stays in place and in the
 * tab order (`aria-disabled`), and its label says why.
 */
export function MuteVoteButton({
  state,
  name,
  onClick,
}: {
  state: Exclude<MuteButtonState, "hidden">;
  name: string;
  onClick: () => void;
}) {
  const copy = chatCopy.mute;
  const off = state !== "ready";
  const label = {
    ready: copy.start(name),
    voteOpen: copy.voteOpen(name),
    muted: copy.isMuted(name),
    selfMuted: copy.selfMuted,
  }[state];
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-disabled={off || undefined}
      onClick={off ? undefined : onClick}
      className={`relative ml-1 inline-flex size-6 flex-none items-center justify-center rounded-sm text-text-secondary transition-colors duration-(--duration-ui) before:absolute before:-inset-x-1 before:top-1/2 before:h-control before:-translate-y-1/2 ${
        off ? "cursor-default opacity-40" : "cursor-pointer hover:text-text-primary"
      }`}
    >
      <Icon name="volume_off" size={16} />
    </button>
  );
}
