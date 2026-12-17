import { opsRect, type DepthPainter } from "./depth";
import type { Rect } from "./placement";
import type { Zoom } from "./layout";
import { screenEdge } from "./zoom";
import type { PetRest } from "./pet";
import { staticPetOps } from "./pet-fly";
import type { SpriteManifest } from "./types";

/** A pet that can be clicked: its owner's seat id and where its frame is drawn, in room pixels. */
export type PetTarget = { seatId: string; rect: Rect };

/** A screen box inside the map stage, in CSS pixels. */
export type ScreenBox = { left: number; top: number; width: number; height: number };

/**
 * The clickable pets of one draw (GAME-042), from the pet painters themselves so the box is where the pixels are.
 * Painter ids: `pet:<seat>` (resting), `petw:own` (the own pet, `ownSeatId`) and `petw:remote:<seat>`; any other
 * `petw:<walkerId>` is a one-off walk with no seat and is skipped. The shadow is not part of the box. First one per seat wins.
 */
export function petTargets(
  painters: readonly Pick<DepthPainter, "id" | "kind" | "ops">[],
  ownSeatId: string | undefined,
): PetTarget[] {
  const out = new Map<string, Rect>();
  for (const p of painters) {
    if (p.kind !== "pet") continue;
    let seatId: string | undefined;
    if (p.id.startsWith("pet:")) seatId = p.id.slice("pet:".length);
    else if (p.id === "petw:own") seatId = ownSeatId;
    else if (p.id.startsWith("petw:remote:")) seatId = p.id.slice("petw:remote:".length);
    if (seatId === undefined || out.has(seatId)) continue;
    const rect = opsRect(
      p.ops.filter(
        (o): o is Extract<typeof o, { type: "frame" }> =>
          o.type === "frame" && o.key !== "pet.shadow",
      ),
    );
    if (rect) out.set(seatId, rect);
  }
  return [...out].map(([seatId, rect]) => ({ seatId, rect }));
}

/**
 * The clickable pets the static canvas draws (idle animation off: reduced motion or `idleFailed`), from the same
 * `staticPetOps` the static layer paints, without the shadow. A rest whose frame is missing has no target.
 */
export function staticPetTargets(
  rests: readonly PetRest[],
  manifest: SpriteManifest,
  headOf?: (seatId: string) => number | undefined,
): PetTarget[] {
  const out: PetTarget[] = [];
  for (const rest of rests) {
    const rect = opsRect(
      staticPetOps(manifest, rest, headOf?.(rest.seatId)).filter((o) => o.key !== "pet.shadow"),
    );
    if (rect) out.push({ seatId: rest.seatId, rect });
  }
  return out;
}

/**
 * The boxes to show: the static layer's pets plus what `WalkLayer` reports. One box per seat, so a pet drawn by both
 * is not doubled; the live box wins (it is where the walking pet is). An empty live report keeps the static ones.
 */
export function mergePetBoxes(
  statics: ReadonlyMap<string, ScreenBox>,
  live: ReadonlyMap<string, ScreenBox>,
): Map<string, ScreenBox> {
  return new Map([...statics, ...live]);
}

/**
 * The screen box of a pet: its drawn frame, grown around its centre to at least `min` px (a tap target), then kept
 * inside `area` (the canvas size) so a pet at the map edge stays reachable.
 */
export function petHitBox(
  rect: Rect,
  bounds: { x: number; y: number },
  zoom: Zoom,
  area: { w: number; h: number },
  min = 24,
): ScreenBox {
  const left = screenEdge(rect.x, bounds.x, zoom);
  const top = screenEdge(rect.y, bounds.y, zoom);
  const w = screenEdge(rect.x + rect.w, bounds.x, zoom) - left;
  const h = screenEdge(rect.y + rect.h, bounds.y, zoom) - top;
  const width = Math.min(Math.max(w, min), area.w);
  const height = Math.min(Math.max(h, min), area.h);
  const x = Math.round(left + w / 2 - width / 2);
  const y = Math.round(top + h / 2 - height / 2);
  return {
    left: Math.max(0, Math.min(x, area.w - width)),
    top: Math.max(0, Math.min(y, area.h - height)),
    width,
    height,
  };
}
