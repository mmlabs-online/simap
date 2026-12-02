import type { DisableImpact } from "@/lib/rooms/types";
import { roomsCopy } from "../copy/rooms";

/** One line per non-zero count; all zero gives the single "nothing to release" line. */
export function disableImpactLines(impact: DisableImpact): string[] {
  const lines: [number, (n: number) => string][] = [
    [impact.occupiedSeats, roomsCopy.disableOccupied],
    [impact.members, roomsCopy.disableMembers],
    [impact.placedDevices, roomsCopy.disableDevices],
    [impact.pendingRequests, roomsCopy.disableRequests],
    [impact.activeCheckIns, roomsCopy.disableCheckIns],
  ];
  const out = lines.filter(([n]) => n > 0).map(([n, text]) => text(n));
  return out.length > 0 ? out : [roomsCopy.disableNothing];
}
