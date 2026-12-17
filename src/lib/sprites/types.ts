/** Draw layers, bottom to top (style guide section 8). */
export type Layer = "floor" | "wall" | "shadow" | "furniture" | "avatar" | "overlay";

export type Direction = "n" | "e" | "s" | "w";

export type SpriteSource = "export" | "map" | "placeholder";

/** Ambient animation of a base key (GAME-009). "over" draws the frames above the base at `offset`; "replace" swaps the base frame. */
export type SpriteAnim = {
  mode: "over" | "replace";
  frames: string[];
  ms: number;
  offset?: [number, number];
};

/** One frame key in `keys.json`. `tiles` is `[w, d]` of the footprint; null means a sub-tile prop. */
export type RegistryEntry = {
  group: string;
  dir: Direction | null;
  layer: Layer;
  tiles: [number, number] | null;
  blocks: boolean;
  shadow: boolean;
  /** Not required in the manifest (renderer falls back to older keys). */
  optional?: boolean;
  /** Draws with this key's manifest frame until it has its own art (GAME-026); never packed. */
  artOf?: string;
  /** Variant key of another (base) key; never placeable (GAME-009). */
  variantOf?: string;
  states?: { on: string };
  anim?: SpriteAnim;
  /** `desk.*` keys only: the tabletop `[x, y, w, h]` in px from the footprint's top-left tile corner (same space as `anchor`), where devices stand (BUG-016). */
  top?: [number, number, number, number];
  /** Px of art above the footprint for an export canvas; default 0 or 16 (style guide section 8). SIM-250 tree only. */
  headroom?: number;
};

export type SpriteFrame = {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Offset in px from the footprint's top-left tile corner to the sprite's top-left; may be negative. */
  anchor: [number, number];
  /** `avatar.body.*` only: offset in px from this frame's top-left to the top-left of the head layers. */
  head?: [number, number];
  tiles: [number, number];
  blocks: boolean;
  states?: { on: string };
  anim?: SpriteAnim;
};

export type ManifestMeta = {
  generator: string;
  version: string;
  sources: Record<string, SpriteSource>;
};

export type SpriteManifest = {
  tile: 32;
  frames: Record<string, SpriteFrame>;
  layers: Layer[];
  meta?: ManifestMeta;
};
