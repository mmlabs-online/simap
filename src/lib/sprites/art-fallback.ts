import { FRAME_KEYS, REGISTRY } from "./registry";
import type { SpriteManifest } from "./types";

/**
 * Fills the frames of registry keys with `artOf` (GAME-026, OQ-124) from the frame of the key they borrow art from,
 * unless the manifest has its own (non-placeholder) frame. Returns a copy; the input is not changed.
 */
export function withArtFallbacks(manifest: SpriteManifest): SpriteManifest {
  let frames: SpriteManifest["frames"] | null = null;
  for (const key of FRAME_KEYS) {
    const source = REGISTRY[key].artOf;
    if (source === undefined) continue;
    const own = manifest.frames[key];
    if (own !== undefined && manifest.meta?.sources[key] !== "placeholder") continue;
    const from = manifest.frames[source];
    if (from === undefined) continue;
    frames ??= { ...manifest.frames };
    frames[key] = { ...from, blocks: REGISTRY[key].blocks };
  }
  return frames === null ? manifest : { ...manifest, frames };
}
