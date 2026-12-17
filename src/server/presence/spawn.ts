import "server-only";
import { spawnTile } from "@/lib/presence/spawn";
import { catalogSpecs, registrySpecs } from "@/lib/sprites/item-spec";
import { walkGrid, type Tile } from "@/lib/sprites/walk-path";
import type { TxClient } from "@/server/db/tx";
import type { OrgScope } from "@/server/http/org-scope";
import { readLayoutRows } from "@/server/layout/layout";

/**
 * PRE-16 / OQ-289: the tile a member appears on when checking in to a lobby, or null when the lobby has no door entry
 * and no free walkable tile. The caller has locked the room and checked that it is open, so the tier ("admin") only
 * skips the visibility filter.
 */
export async function lobbySpawn(
  c: TxClient,
  scope: OrgScope,
  sub: string,
  roomId: string,
  memberId: string,
): Promise<Tile | null> {
  const v = await readLayoutRows(c, scope, sub, roomId, "admin");
  if (!v) return null;
  return spawnTile(
    walkGrid(v.layout, catalogSpecs(v.items, registrySpecs), v.seatShapes),
    memberId,
  );
}
