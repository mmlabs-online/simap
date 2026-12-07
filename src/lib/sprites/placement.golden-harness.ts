import { readFileSync } from "node:fs";
import type { SeatShape } from "@/lib/seat-sets/shape";
import type { SeatPresence } from "@/lib/presence/seat-presence";
import { withArtFallbacks } from "./art-fallback";
import { catalogSpecs, registrySpecs } from "./item-spec";
import type { LayoutItem, RoomLayout, SeatDevice, SeatView } from "./layout";
import { buildDrawList, type DrawList } from "./placement";
import type { Direction, SpriteManifest } from "./types";

/**
 * Adapter between the golden test and `buildDrawList`. This is the only golden file that changes when the API
 * changes (SIM-140.2); the test and its snapshot stay as they were.
 */
export const manifest = withArtFallbacks(
  JSON.parse(
    readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
  ) as SpriteManifest,
);

export type DrawOpts = {
  items?: readonly LayoutItem[];
  image?: (key: string, dir: Direction, version: number) => { w: number; h: number } | null;
  presence?: Readonly<Record<string, SeatPresence>>;
  idle?: boolean;
  ambient?: boolean;
  shapes?: Readonly<Record<string, SeatShape>>;
  views?: Readonly<Record<string, SeatView>>;
  devices?: Readonly<Record<string, readonly SeatDevice[]>>;
};

export function draw(layout: RoomLayout, opts: DrawOpts = {}): DrawList {
  const { items, image, presence, idle, ambient, shapes } = opts;
  return buildDrawList(layout, opts.views ?? {}, manifest, opts.devices ?? {}, undefined, {
    items,
    specs: catalogSpecs(items ?? [], registrySpecs),
    image,
    presence,
    idle,
    ambient,
    shapes,
  });
}
