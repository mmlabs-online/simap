import type { RoomPresenceMember } from "@/lib/presence/types";
import type { RoomPositionDto } from "@/lib/realtime/positions";
import type { PositionWrite } from "@/lib/realtime/position-queue";
import type { RemoteTarget } from "@/lib/sprites/remote";

/**
 * The server's entry of the member at the own seat (PRE-09, OQ-126): the target, null when the member has no entry
 * (the character is at its seat), undefined when the member is not in `members` (nothing to decide yet).
 */
export function ownPosition(
  positions: readonly RoomPositionDto[],
  members: readonly RoomPresenceMember[],
  ownSeatId: string,
): RemoteTarget | null | undefined {
  const me = members.find((m) => m.seatId === ownSeatId);
  if (!me) return undefined;
  const p = positions.find((x) => x.memberId === me.memberId);
  return p ? { x: p.x, y: p.y, sit: p.sit } : null;
}

const same = (a: PositionWrite, b: PositionWrite) =>
  a.kind === "reset"
    ? b.kind === "reset"
    : b.kind === "move" && a.x === b.x && a.y === b.y && a.sit === b.sit;

/**
 * An own entry another tab wrote (last write wins, OQ-126): the write this tab should adopt, or null. Only a stable
 * read counts (no own write in flight or sent since it started) and only once this tab has an acknowledged write, so
 * its own echo and a stale read do nothing.
 */
export function ownForeign(i: {
  entry: RemoteTarget | null | undefined;
  ack: PositionWrite | null;
  stable: boolean;
}): PositionWrite | null {
  if (!i.stable || i.ack === null || i.entry === undefined) return null;
  const w: PositionWrite =
    i.entry === null
      ? { kind: "reset" }
      : { kind: "move", x: i.entry.x, y: i.entry.y, sit: i.entry.sit };
  return same(w, i.ack) ? null : w;
}
