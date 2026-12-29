import type { PositionWrite } from "@/lib/realtime/position-queue";
import type { MoveHandle } from "@/lib/sprites/move-input";
import {
  inScene,
  isScenePlace,
  sceneAsk,
  sceneSpotOf,
  type Scene,
} from "@/lib/sprites/scene-spots";
import { fallbackTile } from "@/lib/sprites/sit-fallback";
import type { Tile, WalkGrid } from "@/lib/sprites/walk-path";
import { movementCopy } from "../copy/movement";
import type { OwnMove } from "./ownMove";

/** What the map shows now, as far as the scene's places depend on it (PRE-17). Read per call. */
export type SceneWorld = {
  grid: WalkGrid | null;
  /** The member is checked in to the shown room: the map walks. */
  canMove: boolean;
  ownSeatId: string | null;
  taken?: ReadonlySet<string>;
  onAsk?: (tile: Tile, any: boolean) => void;
  onStay?: (w: PositionWrite) => void;
  /** The scene's texts; undefined without a scene. */
  text?: { full: string; checkIn: string };
};

/** What a click on the stage is for: a control keeps its click, then the scene, then the normal tile action. */
export function stageTarget(a: {
  insideControl: boolean;
  scene: Scene | null;
  tile: Tile;
  canMove: boolean;
}): "scene" | "tile" | "none" {
  if (!a.insideControl && a.scene && inScene(a.scene, a.tile)) return "scene";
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
  say: (text: string) => void;
}) {
  // `refused`: the place the server has just refused.
  const ask = (clicked: Tile | null, refused?: Tile) => {
    const w = o.read();
    const motion = o.store.get().motion;
    if (!w.grid || !motion) return;
    const a = sceneAsk({
      grid: w.grid,
      motion,
      now: o.now(),
      ownSeatId: w.ownSeatId,
      taken: w.taken,
      clicked,
      refused,
    });
    if (a.kind === "ask") w.onAsk?.(a.tile, a.any);
    else if (a.kind === "unreachable") o.cue(a.tile);
  };
  return {
    /** A click in the scene's area or on its keyboard control; `clicked` is null from the keyboard. */
    activate(clicked: Tile | null) {
      const w = o.read();
      if (!w.canMove) {
        if (w.text) o.say(w.text.checkIn);
        return;
      }
      const on = w.grid ? sceneSpotOf(o.store.get().motion, w.grid) : null;
      // The own place: "stay here", so an ask still waiting must not move the character away.
      if (on && clicked && on.x === clicked.x && on.y === clicked.y) {
        w.onStay?.({ kind: "move", ...on, sit: true });
        return;
      }
      ask(clicked);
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
      if (isScenePlace(w.grid, spot)) ask(null, spot);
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
      if (code !== "spot_taken") o.cue(spot);
      else if (!any) ask(null, spot);
      else if (w.text) o.say(w.text.full);
    }) as MoveHandle["sceneRefused"],
  };
}
