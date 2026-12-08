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
 * read counts (no own write in flight or sent since it started), so its own echo and a stale read do nothing. A tab
 * with no write yet (`ack` null, e.g. after a reload) is at its seat, so it compares against a reset and adopts the
 * server entry (BUG-022).
 */
export function ownForeign(i: {
  entry: RemoteTarget | null | undefined;
  ack: PositionWrite | null;
  stable: boolean;
}): PositionWrite | null {
  if (!i.stable || i.entry === undefined) return null;
  const base: PositionWrite = i.ack ?? { kind: "reset" };
  const w: PositionWrite =
    i.entry === null
      ? { kind: "reset" }
      : { kind: "move", x: i.entry.x, y: i.entry.y, sit: i.entry.sit };
  return same(w, base) ? null : w;
}

/**
 * The own entry to hand to the map, or null. Nothing is computed before the map that applies it is mounted, so the
 * adoption (which sets the comparison base) is never spent while no map can receive it (BUG-022).
 */
export function ownRemoteFor(i: {
  steer: boolean;
  seatId: string | null;
  members: readonly RoomPresenceMember[] | null;
  positions: readonly RoomPositionDto[];
  mapReady: boolean;
  ack: PositionWrite | null;
  stable: boolean;
}): PositionWrite | null {
  if (!i.steer || !i.seatId || !i.members || !i.mapReady) return null;
  return ownForeign({
    entry: ownPosition(i.positions, i.members, i.seatId),
    ack: i.ack,
    stable: i.stable,
  });
}
