import type { ArenaRect } from "./arena";
import { TILE } from "./placement";
import type { Direction } from "./types";
import { walkTarget, type Tile, type WalkGrid, type WalkWho } from "./walk-path";

/** What the map's input emits for the movement controller (PRE-09, GAME-028). */
export type MoveIntent =
  | { kind: "goto"; tile: Tile }
  | { kind: "sit"; spot: Tile }
  | { kind: "seat" }
  | { kind: "step"; dir: Direction }
  /** Turn a character at rest toward `dir`; never walks (the buying pose, GAM-04). */
  | { kind: "face"; dir: Direction };

/** What the controller answers; only "unreachable" and "invalid" show the cue. */
export type MoveOutcome = { ok: true } | { ok: false; reason: "unreachable" | "invalid" };

/** `not_ready`: there is no character to walk yet. */
export type GoNear = { ok: true; tile: Tile } | { ok: false; reason: "no_spot" | "not_ready" };

/** Filled by the map's controller (GAME-028); lets controls outside the map send intents. */
export type MoveHandle = {
  intent: (i: MoveIntent) => MoveOutcome;
  /** Walks to the own xì dách chair (GAM-16); already there or on the way: the write is sent again. */
  toChair: (tile: Tile) => MoveOutcome;
  /** The server refused a chair write with `not_your_chair`: stand beside it or go home, with the text. */
  chairRefused: (spot: Tile) => void;
  /** A newer round's player has the chair this character sat on: says so. */
  displaced: () => void;
  /** The server refused a sit write with `spot_taken` (GAME-033): walk to a free tile next to the spot, show the cue. */
  spotTaken: (spot: Tile) => void;
  /** The server gave a scene place (PRE-17): walk there without writing it again. */
  sceneAccepted: (tile: Tile) => void;
  /** An ask for a scene place was refused; `any`: it asked for any place of the scene. */
  sceneRefused: (spot: Tile, any: boolean, code: string) => void;
  /** Walks to a free tile by the arena, preferring one outside `avoid` (GAM-09, D245). */
  goNear: (rect: ArenaRect, avoid: ReadonlySet<string>) => GoNear;
};

/** The direction from one tile toward another: the larger distance wins, a tie turns vertically, the same tile is "s". */
export function dirToward(from: Tile, to: Tile): Direction {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? "e" : "w";
  if (dy === 0) return "s";
  return dy > 0 ? "s" : "n";
}

/** Only a member checked in to the shown room moves (PRE-09). Browse mode and the super-admin have no presence. */
export function canSteer(a: { myRoomId: string | null; shownRoomId: string | null }): boolean {
  return a.myRoomId !== null && a.myRoomId === a.shownRoomId;
}

/** A target that takes typed text: arrows and Esc belong to it. */
export function isTypingTarget(target: unknown): boolean {
  const t = target as { tagName?: string; isContentEditable?: boolean } | null | undefined;
  if (!t) return false;
  if (t.isContentEditable) return true;
  const tag = (t.tagName ?? "").toUpperCase();
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

type KeyLike = {
  key: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
};

const ARROW_DIR: Record<string, Direction> = {
  ArrowUp: "n",
  ArrowDown: "s",
  ArrowLeft: "w",
  ArrowRight: "e",
};
const PAN_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "PageUp",
  "PageDown",
  "Home",
  "End",
]);

/**
 * What a key on the focused map does. While steering, plain arrows step and Shift + a pan key pans (OQ-118);
 * otherwise plain pan keys pan and Shift does nothing, as before.
 */
export function keyAction(
  e: KeyLike,
  steer: boolean,
): { kind: "step"; dir: Direction } | { kind: "pan" } | { kind: "none" } {
  if (e.ctrlKey || e.altKey || e.metaKey || !PAN_KEYS.has(e.key)) return { kind: "none" };
  if (!steer) return e.shiftKey ? { kind: "none" } : { kind: "pan" };
  if (e.shiftKey) return { kind: "pan" };
  const dir = ARROW_DIR[e.key];
  return dir ? { kind: "step", dir } : { kind: "pan" };
}

/**
 * The tile under a point given relative to the stage's top-left in screen px. `rectWidth` is the stage's drawn width
 * and `layoutWidth` its layout width; they differ while a zoom ease scales the stage.
 */
export function tileAtPoint(
  p: { x: number; y: number },
  stage: { rectWidth: number; layoutWidth: number },
  bounds: { x: number; y: number },
  zoom: number,
): Tile {
  const s = stage.rectWidth > 0 ? stage.layoutWidth / stage.rectWidth : 1;
  return {
    x: Math.floor(((p.x * s) / zoom + bounds.x) / TILE),
    y: Math.floor(((p.y * s) / zoom + bounds.y) / TILE),
  };
}

/** A click on the map: nothing, a move intent, or the "can't reach" cue on the tile. */
export function clickAction(a: {
  grid: WalkGrid;
  tile: Tile;
  who: WalkWho;
  insideControl: boolean;
}): { kind: "none" } | { kind: "intent"; intent: MoveIntent } | { kind: "cue"; tile: Tile } {
  if (a.insideControl) return { kind: "none" };
  const t = walkTarget(a.grid, a.tile, a.who);
  if (!t.ok) return t.reason === "out_of_bounds" ? { kind: "none" } : { kind: "cue", tile: a.tile };
  if (t.kind === "free") return { kind: "intent", intent: { kind: "goto", tile: a.tile } };
  if (t.kind === "sit") return { kind: "intent", intent: { kind: "sit", spot: a.tile } };
  return { kind: "intent", intent: { kind: "seat" } };
}

type My = { roomId: string; seatId: string | null } | null;

/** "Sit here" in the member's own checked-in seat's detail, while they are away from it. */
export function showSitHere(a: {
  my: My;
  shownRoomId: string | null;
  detailSeatId: string | null;
  away: boolean;
}): boolean {
  return (
    a.my !== null &&
    a.away &&
    a.my.roomId === a.shownRoomId &&
    a.detailSeatId !== null &&
    a.detailSeatId === a.my.seatId
  );
}

/** "Back to my seat" beside Check out, while away from the own seat in the shown room. */
export function showBackToSeat(a: {
  my: My;
  shownRoomId: string | null;
  checkoutShown: boolean;
  away: boolean;
}): boolean {
  return (
    a.my !== null &&
    a.my.seatId !== null &&
    a.checkoutShown &&
    a.away &&
    a.my.roomId === a.shownRoomId
  );
}
