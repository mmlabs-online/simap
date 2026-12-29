/** GAM-21 *On the map*: what the room map shows of one room read at a server instant. Pure code. */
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
