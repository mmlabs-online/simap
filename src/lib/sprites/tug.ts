/**
 * The tug-of-war art (LAY-07 *Tug-of-war machine*, GAM-19, SIM-291): the machine's frame keys, the layout of the
 * opponent sheet and which pose an opponent shows. `scripts/sprites/tug.mjs` draws both and holds its own copy of the
 * layout; a test keeps them equal. Pure code.
 */
import type { TugOpponentId } from "@/lib/tug/rules";
import type { TugCue } from "@/lib/tug/schedule";

/** The library key of the tug-of-war machine fixture (LAY-07, GAM-18). */
export const TUG_MACHINE_KEY = "machine.tug";

/** The busy frame: the machine with this opponent on its screen. */
export function tugMachineBusyKey(opponent: TugOpponentId): string {
  return `${TUG_MACHINE_KEY}.on.${opponent}`;
}

/** Side of a pose frame on the sheet, px. */
export const TUG_POSE_SIZE = 64;

/**
 * Rows of a pose frame where the rope meets its left edge, top and bottom inclusive, outline included: every frame but
 * win and lose.
 */
export const TUG_ROPE_ROWS: readonly [number, number] = [32, 37];

/** The same rows in the win and lose frames, where the rope lies on the floor. */
export const TUG_ROPE_FLOOR_ROWS: readonly [number, number] = [56, 61];

/** The colours of the rope on the sheet, to draw on to the member's side. */
export const TUG_ROPE_COLOURS = { edge: "#2a3140", cord: "#cdb995", twist: "#a5805c" } as const;

/**
 * One row per opponent in ladder order; the index is the column. Opponents face left, towards the member. "win" and
 * "lose" are the opponent's own result.
 */
export const TUG_POSES: Readonly<Record<TugOpponentId, readonly string[]>> = {
  cat: ["pull.0", "pull.1", "win", "lose", "warn.nap", "nap"],
  buffalo: ["pull.0", "pull.1", "win", "lose", "warn.yank"],
  monkey: ["pull.0", "pull.1", "win", "lose", "warn.burst"],
  elephant: ["pull.0", "pull.1", "win", "lose", "warn.heavier"],
  dragon: ["pull.0", "pull.1", "win", "lose", "warn.nap", "nap", "warn.yank", "warn.burst"],
};

/** First 12 hex of the sha256 of public/sprites/tug.png (a test checks it). */
export const TUG_SHEET_VERSION = "679db6fb71af";

export const TUG_SHEET_URL = `/sprites/tug.png?v=${TUG_SHEET_VERSION}`;

/** Frame rectangle on the sheet, or null for a pose the opponent does not have. */
export function tugPoseRect(
  opponent: TugOpponentId,
  pose: string,
): { x: number; y: number; w: number; h: number } | null {
  const column = TUG_POSES[opponent].indexOf(pose);
  if (column < 0) return null;
  const row = Object.keys(TUG_POSES).indexOf(opponent);
  return {
    x: column * TUG_POSE_SIZE,
    y: row * TUG_POSE_SIZE,
    w: TUG_POSE_SIZE,
    h: TUG_POSE_SIZE,
  };
}

/** Ticks a pull frame stays: calm, and while the opponent yanks, bursts or gets heavier. */
const PULL_TICKS = 10;
const ACT_TICKS = 4;

/**
 * The pose during the match. A warning and a nap are still; otherwise the two pull frames alternate, faster during an
 * act (never three changes back and forth a second), and not at all with reduced motion. A kind the opponent has no
 * frame for (a later rules version) gives "pull.0".
 */
export function tugPose(
  opponent: TugOpponentId,
  cue: TugCue | null,
  tick: number,
  reducedMotion = false,
): string {
  const poses = TUG_POSES[opponent];
  if (cue) {
    if (!poses.includes(`warn.${cue.kind}`)) return "pull.0";
    if (cue.stage === "warn") return `warn.${cue.kind}`;
    if (cue.kind === "nap") return "nap";
  }
  if (reducedMotion) return "pull.0";
  return Math.floor(tick / (cue ? ACT_TICKS : PULL_TICKS)) % 2 ? "pull.1" : "pull.0";
}
