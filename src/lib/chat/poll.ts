import { nextPollDelay, SAFETY_NET_MS } from "@/lib/presence/poll";

/** Chat polling (PRE-08): every 3-5 s while the Chat tab is open, else the presence cadence of 30-60 s; paused while hidden. */
export const CHAT_POLL_OPEN_MS = 4000;
export const CHAT_POLL_OPEN_FAILURE_MS = 5000;

export function chatPollDelay({
  visible,
  chatOpen,
  failures,
  live = false,
}: {
  visible: boolean;
  chatOpen: boolean;
  failures: number;
  /** The room event stream is up (D93): polling is only a safety net, on both tabs. */
  live?: boolean;
}): number | null {
  if (!visible) return null;
  if (live) return SAFETY_NET_MS;
  if (!chatOpen) return nextPollDelay(true, failures);
  return failures > 0 ? CHAT_POLL_OPEN_FAILURE_MS : CHAT_POLL_OPEN_MS;
}
