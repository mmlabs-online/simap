import type { PositionWrite } from "@/lib/realtime/position-queue";
import type { MoveHandle } from "@/lib/sprites/move-input";
import { sceneAsk, sceneAt, sceneIdAt, sceneSpotOf, type Scene } from "@/lib/sprites/scene-spots";
import { fallbackTile } from "@/lib/sprites/sit-fallback";
import type { Tile, WalkGrid } from "@/lib/sprites/walk-path";
import { movementCopy } from "../copy/movement";
import type { OwnMove } from "./ownMove";

/** What the map shows now, as far as the scenes' places depend on it (PRE-17). Read per call. */
export type SceneWorld = {
  grid: WalkGrid | null;
  /** The member is checked in to the shown room: the map walks. */
  canMove: boolean;
  ownSeatId: string | null;
  taken?: ReadonlySet<string>;
  onAsk?: (tile: Tile, any: boolean) => void;
  onStay?: (w: PositionWrite) => void;
  /** The texts of a scene by its id; undefined for no such scene. */
  textOf?: (scene: string) => { full: string; checkIn: string } | undefined;
};

/** What a click on the stage is for: a control keeps its click, then a scene, then the normal tile action. */
export function stageTarget(a: {
  insideControl: boolean;
  scenes: readonly Scene[];
  grid: WalkGrid;
  tile: Tile;
  canMove: boolean;
}): Scene | "tile" | "none" {
  const scene = a.insideControl ? null : sceneAt(a.scenes, a.grid, a.tile);
  if (scene) return scene;
  return a.canMove && !a.insideControl ? "tile" : "none";
}

/** The tile a new walk is judged from: where the current one starts, else where the character rests. */
export function walkStart(w: SceneWorld, store: Pick<OwnMove, "get">): Tile | undefined {
  const m = store.get().motion;
  const seat = w.ownSeatId ? w.grid?.spots[w.ownSeatId] : undefined;
  return m?.walk?.path?.[0] ?? (m && m.rest.kind !== "seat" ? m.rest.tile : (m?.spawn ?? seat));
}

/** Asking for a scene place and what the server answers (PRE-17). Nobody walks before the answer. */
export function createSceneMove(o: {
  read: () => SceneWorld;
  store: Pick<OwnMove, "get" | "intent" | "enter">;
  now: () => number;
  /** The "can't reach" cue on a tile, or another short cue. */
  cue: (tile: Tile, label?: string) => void;
  say: (scene: string, text: string) => void;
}) {
  // The scene last asked for.
  let asked: string | null = null;
  // The own place: "stay here", so an ask still waiting must not move the character away.
  const stay = (scene: string, on: Tile) => {
    asked = scene;
    o.read().onStay?.({ kind: "move", ...on, sit: true });
  };
  // `refused`: the place the server has just refused.
  const ask = (scene: string, clicked: Tile | null, refused?: Tile) => {
    const w = o.read();
    const motion = o.store.get().motion;
    if (!w.grid || !motion) return;
    const a = sceneAsk({
      grid: w.grid,
      scene,
      motion,
      now: o.now(),
      ownSeatId: w.ownSeatId,
      taken: w.taken,
      clicked,
      refused,
    });
    if (a.kind === "ask") {
      asked = scene;
      w.onAsk?.(a.tile, a.any);
    } else if (a.kind === "unreachable") o.cue(a.tile);
    else if (asked !== null && asked !== scene) {
      // The last click wins: back on the own scene while another one is being asked for.
      const on = sceneSpotOf(motion, w.grid);
      if (on && sceneIdAt(w.grid, on) === scene) stay(scene, on);
    }
  };
  return {
    /** A click in a scene's area or on its keyboard control; `clicked` is null from the keyboard. */
    activate(scene: string, clicked: Tile | null) {
      const w = o.read();
      if (!w.canMove) {
        const text = w.textOf?.(scene);
        if (text) o.say(scene, text.checkIn);
        return;
      }
      const on = w.grid ? sceneSpotOf(o.store.get().motion, w.grid) : null;
      if (on && clicked && on.x === clicked.x && on.y === clicked.y) return stay(scene, on);
      ask(scene, clicked);
    },
    // GAME-033: a sit write was refused (`spot_taken`): stand beside the spot, or go back to the seat, with the cue.
    spotTaken(spot: Tile) {
      const w = o.read();
      if (!w.grid) return;
      const tile = fallbackTile(w.grid, spot, walkStart(w, o.store) ?? spot, w.taken);
      const out = tile ? o.store.intent({ kind: "goto", tile }) : { ok: false as const };
      if (!out.ok) o.store.intent({ kind: "seat" });
      o.cue(spot, movementCopy.spotTaken);
      // PRE-17: an arrow step onto a place held after all, so ask for the next one.
      const scene = sceneIdAt(w.grid, spot);
      if (scene !== null) ask(scene, null, spot);
    },
    // GAM-16: a chair write was refused (`not_your_chair`): off the chair, unless the member has moved on already.
    chairRefused(spot: Tile) {
      const w = o.read();
      const rest = o.store.get().motion?.rest;
      if (!w.grid || rest?.kind !== "sit" || rest.tile.x !== spot.x || rest.tile.y !== spot.y)
        return;
      const tile = fallbackTile(w.grid, spot, walkStart(w, o.store) ?? spot, w.taken);
      const out = tile ? o.store.intent({ kind: "goto", tile }) : { ok: false as const };
      if (!out.ok) o.store.intent({ kind: "seat" });
    },
    sceneAccepted: ((tile) => o.store.enter(tile)) as MoveHandle["sceneAccepted"],
    sceneRefused: ((spot, any, code) => {
      const w = o.read();
      if (code !== "spot_taken") return o.cue(spot);
      // A layout saved meanwhile may have no scene there any more.
      const scene = w.grid ? sceneIdAt(w.grid, spot) : null;
      if (scene === null) return;
      if (!any) return ask(scene, null, spot);
      const text = w.textOf?.(scene);
      if (text) o.say(scene, text.full);
    }) as MoveHandle["sceneRefused"],
  };
}
