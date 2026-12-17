import { isPetDrawKey, parseCharacterLook } from "@/lib/character-look/resolve";
import { spawnTile } from "@/lib/presence/spawn";
import type { PresenceStatus } from "@/lib/presence/status";
import type { RoomPresenceMember } from "@/lib/presence/types";
import type { Who } from "@/lib/sprites/walk";
import type { Tile, WalkGrid } from "@/lib/sprites/walk-path";

/** A member checked in to a lobby, as the map draws it (PRE-16). */
export type LobbyMember = {
  memberId: string;
  name: string;
  who: Who;
  status: PresenceStatus | null;
};

/**
 * Where a lobby member with no position stands (PRE-16): the server's own spawn rule on the map's grid, so the server's
 * kiosk reach and the client agree. Null without a grid or with no free tile.
 */
export const lobbyHome = (
  grid: Pick<WalkGrid, "w" | "h" | "entries" | "free"> | null,
  memberId: string,
): Tile | null => (grid ? spawnTile(grid, memberId) : null);

/** The look of a lobby member: the server's `character`, else the seed look (an older answer). Its pet when the answer carries a valid one (SIM-248; was Q4). */
export function lobbyWho(m: Pick<RoomPresenceMember, "memberId" | "character" | "pet">): Who {
  const character = parseCharacterLook(m.character);
  return {
    seed: m.memberId,
    look: null,
    ...(character ? { character } : {}),
    ...(isPetDrawKey(m.pet) ? { pet: m.pet } : {}),
  };
}

/** The seatless members of a room's presence, in answer order. */
export const lobbyRoster = (members: readonly RoomPresenceMember[]): LobbyMember[] =>
  members
    .filter((m) => m.seatId === null)
    .map((m) => ({
      memberId: m.memberId,
      name: m.displayName,
      who: lobbyWho(m),
      status: m.status,
    }));
