import "server-only";
import type { Tier } from "@/lib/auth/tier";
import type { OrgScope } from "@/server/http/org-scope";
import { findVisibleRoom } from "@/server/rooms/visibility";

/** True when the caller's tier may see the room (R6): another org's room, and a disabled room for a User, look missing. */
export async function roomInOrg(
  db: { query(text: string, values: unknown[]): Promise<{ rows: any[] }> },
  scope: OrgScope,
  tier: Tier,
  roomId: string,
): Promise<boolean> {
  return (await findVisibleRoom(db, scope, tier, roomId)) !== null;
}
