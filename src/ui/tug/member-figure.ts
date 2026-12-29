/**
 * The member's side of the rope: their own character in today's walk, sit and wave frames. Every pose is drawn in one
 * box with the feet on one row, so the figure never jumps. Pure code.
 */
import {
  characterOps,
  hasWave,
  walkKeyFrame,
  type CharacterLook,
  type CharacterOp,
  type Pose,
} from "@/lib/sprites/character";
import type { SpriteManifest } from "@/lib/sprites/types";

export type MemberPose = "pull0" | "pull1" | "brace" | "stand" | "win0" | "win1" | "lose";

/** The row of the 32 px cell the feet stand on. */
export const MEMBER_GROUND = 31;

export type MemberFigure = {
  /** The box, in art pixels from the top left of the cell. */
  box: { x: number; y: number; w: number; h: number };
  /** Layers of each pose, bottom to top; `dx`/`dy` are relative to the box. */
  poses: Record<MemberPose, CharacterOp[]>;
};

export function memberFigure(manifest: SpriteManifest, wanted: CharacterLook): MemberFigure {
  // Nothing held: the hands are for the rope.
  const look = { ...wanted, hand: null };
  const ops = (pose: Pose): CharacterOp[] => characterOps(look, pose, manifest);
  const stand = ops({ anim: "stand", dir: "e", frame: 0 });
  const pull = (frame: number) =>
    ops({ anim: "walk", dir: "e", frame: walkKeyFrame(manifest, "e", frame) });
  const wave = (frame: number) =>
    hasWave(look, manifest) ? ops({ anim: "wave", dir: "s", frame }) : stand;
  // A seated frame is raised to sit on a chair: here it sits on the ground.
  const seated = (dir: "e" | "s") => {
    const layers = ops({ anim: "sit", dir, frame: 0 });
    const body = layers.find((o) => o.slot === "body");
    const drop = body ? Math.max(0, -body.dy - 1) : 0;
    return layers.map((o) => (o.slot === "shadow" ? o : { ...o, dy: o.dy + drop }));
  };
  const poses: Record<MemberPose, CharacterOp[]> = {
    pull0: pull(0),
    pull1: pull(1),
    brace: seated("e"),
    stand,
    win0: wave(0),
    win1: wave(1),
    lose: seated("s"),
  };

  const all = Object.values(poses).flat();
  const x = Math.min(0, ...all.map((o) => o.dx));
  const y = Math.min(0, ...all.map((o) => o.dy));
  const box = {
    x,
    y,
    w: Math.max(32, ...all.map((o) => o.dx + o.w)) - x,
    h: Math.max(32, ...all.map((o) => o.dy + o.h)) - y,
  };
  for (const name of Object.keys(poses) as MemberPose[])
    poses[name] = poses[name].map((o) => ({ ...o, dx: o.dx - x, dy: o.dy - y }));
  return { box, poses };
}
