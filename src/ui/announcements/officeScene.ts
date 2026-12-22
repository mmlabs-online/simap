/**
 * Frames of the office atlas (public/sprites/office.json) used by the "What's new" card header (NTF-02, design A).
 * Decorative only. A test checks these and the version below against the atlas json, so a re-packed atlas fails loudly.
 */
export const OFFICE_ATLAS_WIDTH = 1024;

/** Must equal `meta.version` of public/sprites/office.json (checked by a test); keeps a cached old office.png from being reused. */
export const OFFICE_ATLAS_VERSION = "e05f57caf3cf";

export function officeSceneImageUrl(): string {
  return `/sprites/office.png?v=${encodeURIComponent(OFFICE_ATLAS_VERSION)}`;
}

export type SceneProp = {
  frame: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Position in CSS px (sprites are drawn at 2x), from the left, or from the right for props anchored right. */
  at: { left: number; top: number } | { right: number; top: number };
};

export const SCENE_SCALE = 2;

export const SCENE_PROPS: SceneProp[] = [
  { frame: "window.double", x: 670, y: 238, w: 52, h: 42, at: { left: 36, top: 10 } },
  { frame: "whiteboard", x: 527, y: 238, w: 64, h: 48, at: { left: 150, top: 2 } },
  { frame: "lamp.floor", x: 887, y: 129, w: 32, h: 48, at: { left: 2, top: 36 } },
  { frame: "plant.tall", x: 396, y: 238, w: 32, h: 48, at: { right: 62, top: 30 } },
  { frame: "counter.coffee", x: 632, y: 129, w: 32, h: 48, at: { right: 6, top: 52 } },
];
