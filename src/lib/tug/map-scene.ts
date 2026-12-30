/**
 * GAM-21 *On the map*: what the room map shows of one room read at a server instant, and which machine offers the
 * viewer **Play**. Pure code.
 */
import { chebyshevToRect, isNearKiosk } from "../lottery/near";
import { TUG_WIN_SHOW_MS, type TugRoomState } from "./play";
import type { TugOpponentId } from "./rules";

export type TugMapEntry = {
  /** The machine's tile. */
  x: number;
  y: number;
  memberId: string;
  name: string;
  opponent: TugOpponentId;
};
export type TugMapWin = TugMapEntry & { at: string };

export type TugMapScene = {
  busy: readonly TugMapEntry[];
  /** At most one per machine, the newest. */
  wins: readonly TugMapWin[];
  /** The server instant (ms) at which the scene next changes by itself, or null. */
  nextAt: number | null;
  /** Equal while nothing shown changes. */
  key: string;
};

/**
 * A match that ran out frees its machine at `until` (no signal is sent for it); a win shows until `at` + 5 s. A loss is
 * never in the answer. The server lists only wins that happened, so a clock estimate a little behind `at` still shows
 * one. With the game off the scene is empty.
 */
export function tugMapScene(state: TugRoomState, serverMs: number): TugMapScene {
  const busy: TugMapEntry[] = [];
  const newest = new Map<string, TugMapWin>();
  const ends: number[] = [];
  if (state.enabled) {
    for (const { x, y, player } of state.machines) {
      if (!player) continue;
      const until = Date.parse(player.until);
      if (!(until > serverMs)) continue;
      const { memberId, name, opponent } = player;
      busy.push({ x, y, memberId, name, opponent });
      ends.push(until);
    }
    for (const w of state.wins) {
      const end = Date.parse(w.at) + TUG_WIN_SHOW_MS;
      if (!(end > serverMs)) continue;
      const kept = newest.get(`${w.x},${w.y}`);
      if (!kept || Date.parse(w.at) >= Date.parse(kept.at)) newest.set(`${w.x},${w.y}`, w);
    }
    for (const w of newest.values()) ends.push(Date.parse(w.at) + TUG_WIN_SHOW_MS);
  }
  const wins = [...newest.values()];
  return {
    busy,
    wins,
    nextAt: ends.length > 0 ? Math.min(...ends) : null,
    key: JSON.stringify([busy, wins]),
  };
}

/** A member who can get the **Play** button on their own screen: where they stand, as a whole tile. */
export type TugViewer = { memberId: string; tile: { x: number; y: number } };

/**
 * Null unless the member is checked in to the shown room, is not a super admin, their member id is known (their own
 * match could not be told apart without it) and their tile is of this room. The tile is only for showing the button:
 * the server checks the distance on its own stored position.
 */
export function tugViewer(i: {
  steer: boolean;
  superAdmin: boolean;
  memberId: string | null;
  roomId: string | null;
  tile: { roomId: string | null; x: number; y: number } | null;
}): TugViewer | null {
  const { memberId, tile } = i;
  if (!i.steer || i.superAdmin || memberId === null || !tile || tile.roomId !== i.roomId)
    return null;
  return { memberId, tile: { x: Math.round(tile.x), y: Math.round(tile.y) } };
}

/**
 * The machine that offers **Play**: of the free ones within reach, the nearest; on a tie the one whose centre is
 * closest, then the upper, then the left one. None while the game or points are off or the viewer's own match runs.
 * `machines` are the footprints of the layout; one that the read does not list is left out. `state` is this room's.
 */
export function playMachine(i: {
  state: TugRoomState;
  scene: TugMapScene;
  machines: readonly { x: number; y: number; w: number; h: number }[];
  viewer: TugViewer;
}): { x: number; y: number } | null {
  const { state, scene, viewer } = i;
  if (!state.enabled || !state.pointsOn) return null;
  if (scene.busy.some((b) => b.memberId === viewer.memberId)) return null;
  const at = (m: { x: number; y: number }) => (o: { x: number; y: number }) =>
    o.x === m.x && o.y === m.y;
  const { tile } = viewer;
  const far = (m: { x: number; y: number; w: number; h: number }) =>
    Math.hypot(m.x + (m.w - 1) / 2 - tile.x, m.y + (m.h - 1) / 2 - tile.y);
  const [best] = i.machines
    .filter((m) => state.machines.some(at(m)) && !scene.busy.some(at(m)) && isNearKiosk(tile, m))
    .sort(
      (a, b) =>
        chebyshevToRect(tile, a) - chebyshevToRect(tile, b) ||
        far(a) - far(b) ||
        a.y - b.y ||
        a.x - b.x,
    );
  return best ? { x: best.x, y: best.y } : null;
}
