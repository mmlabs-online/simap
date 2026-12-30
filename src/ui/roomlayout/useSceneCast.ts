"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { ownPlaceKey, sceneCast } from "@/lib/scene-picture/cast";
import type { LobbyMember } from "@/lib/presence/home";
import { libraryItem, mapItemName } from "@/lib/map-items/library";
import { layerPainters, sortPainters, type DepthPainter } from "@/lib/sprites/depth";
import type { ItemSpecLookup } from "@/lib/sprites/item-spec";
import type { LayoutItem, RoomLayout, SeatView } from "@/lib/sprites/layout";
import { followKey, type Motion } from "@/lib/sprites/move";
import { isFlyingPet, type PetRest } from "@/lib/sprites/pet";
import { buildDrawList, TILE, type DrawList } from "@/lib/sprites/placement";
import { isSceneKey } from "@/lib/sprites/scene";
import { sceneIdAt, sceneSpotOf, type Scene } from "@/lib/sprites/scene-spots";
import type { WalkGrid } from "@/lib/sprites/walk-path";
import { roomlayoutCopy } from "../copy/roomlayout";
import type { CatalogImages } from "./catalog-images";
import type { Atlas } from "./loadAtlas";

/** What the map shows of one scene at one instant: the scene alone, the characters on its places and their pets. */
export type SceneCast = {
  /** The own place (`ownPlaceKey`). */
  place: string | null;
  atlas: Atlas;
  images?: CatalogImages["source"];
  /** The scene item alone: no floor, no seats, no other fixture. */
  scene: DrawList;
  people: DepthPainter[];
  /** Left to right; `x` is the middle of the member's place in room px. */
  members: readonly { x: number; name: string }[];
  /** The item's catalog name, which an Admin may have changed. */
  itemName: string;
};

export type SceneCastReader = () => SceneCast | null;

export type SceneCastInput = {
  roomId: string;
  layout: RoomLayout;
  specs: ItemSpecLookup;
  items?: readonly LayoutItem[];
  atlas: Atlas | null;
  images?: Pick<CatalogImages, "source" | "itemSize">;
  grid: WalkGrid | null;
  scenes: readonly Scene[];
  /** The viewer can move here; without it there is no own place. */
  canMove: boolean;
  own: Motion | null;
  others: readonly Motion[];
  offSeat?: Readonly<Record<string, PetRest>>;
  hiddenPets?: ReadonlySet<string>;
  seatViews: Readonly<Record<string, SeatView>>;
  lobby?: readonly Pick<LobbyMember, "memberId" | "name">[];
};

/** How far above its still place a flier is drawn in a picture, so that hair and headwear do not hide it. */
const FLIER_LIFT = 6;

/** A still flier sits half behind its owner's head, which reads as a hair clip in a picture: lifted, and in front. */
function liftFliers(painters: DepthPainter[], cast: readonly Motion[]): DepthPainter[] {
  const ids = new Set(
    cast.filter((m) => isFlyingPet(m.who.pet)).map((m) => `petw:remote:${followKey(m)}`),
  );
  return sortPainters(
    painters.map((p) =>
      ids.has(p.id)
        ? {
            ...p,
            baseY: p.baseY + 0.5,
            ops: p.ops.map((op) => ({ ...op, y: op.y - FLIER_LIFT })),
          }
        : p,
    ),
  );
}

/** The scene the own character is in or walking to; else the only one of the room. */
function sceneOfViewer(o: SceneCastInput): Scene | null {
  const spot = o.grid ? sceneSpotOf(o.own, o.grid) : null;
  if (!spot) return o.scenes.length === 1 ? o.scenes[0]! : null;
  const id = sceneIdAt(o.grid!, spot);
  return o.scenes.find((s) => s.id === id) ?? null;
}

const placeOf = (o: SceneCastInput) =>
  o.canMove ? ownPlaceKey(o.roomId, sceneOfViewer(o), o.own, o.grid) : null;

/** The viewer's scene and who is on it at `now`; null without the art, the scene or anyone on it. */
export function readSceneCast(o: SceneCastInput, now: number): SceneCast | null {
  const { atlas, grid, specs } = o;
  const own = sceneOfViewer(o);
  if (!atlas || !grid || !own) return null;
  const fixture = o.layout.fixtures.find((f) => {
    const key = specs(f.sprite)?.libraryKey;
    return !!key && isSceneKey(key) && `${f.x},${f.y}` === own.id;
  });
  const cast = sceneCast(o.own, o.others, grid, now).filter(
    (m) => sceneIdAt(grid, sceneSpotOf(m, grid)!) === own.id,
  );
  if (!fixture || cast.length === 0) return null;
  const scene = buildDrawList(
    { ...o.layout, floors: [], seats: [], fixtures: [fixture] },
    {},
    atlas.manifest,
    {},
    undefined,
    { items: o.items, specs, image: o.images?.itemSize, depth: true },
  );
  if (scene.ops.length === 0) return null;
  const painters = layerPainters({
    idle: [],
    ambient: [],
    walkers: [],
    own: null,
    remote: cast,
    // The scene's own: a pet that rests behind the backdrop is hidden by it.
    occluders: scene.occluders ?? [],
    manifest: atlas.manifest,
    now,
    petGrid: grid,
    offSeat: o.offSeat,
    fly: { clock: 0, still: true },
    hiddenPets: o.hiddenPets,
  });
  const people = liftFliers(painters, cast);
  const members = cast.map((m) => {
    const name =
      m.seatId === null
        ? o.lobby?.find((l) => l.memberId === m.memberId)?.name
        : o.seatViews[m.seatId]?.name;
    return {
      x: (sceneSpotOf(m, grid)!.x + 0.5) * TILE,
      name: name?.trim() || roomlayoutCopy.presence.unnamed,
    };
  });
  const row = o.items?.find((i) => i.builtinKey === fixture.sprite);
  return {
    place: placeOf(o),
    atlas,
    images: o.images?.source,
    scene,
    people,
    members,
    itemName: row?.name ?? libraryItem(own.key)?.name ?? mapItemName(own.key),
  };
}

/** Fills `reader` while the map is mounted and reports the own place (PRE-17); null when the map goes. */
export function useSceneCast(
  o: SceneCastInput & {
    reader?: { current: SceneCastReader | null };
    onPlace?: (key: string | null) => void;
  },
): void {
  const latest = useRef(o);
  latest.current = o;
  const { reader } = o;
  useLayoutEffect(() => {
    if (!reader) return;
    reader.current = () => readSceneCast(latest.current, performance.now());
    return () => {
      reader.current = null;
    };
  }, [reader]);
  const key = placeOf(o);
  // Kept when the page stops passing it, so that the loss of the place is still reported.
  const report = useRef(o.onPlace);
  if (o.onPlace) report.current = o.onPlace;
  useEffect(() => {
    report.current?.(key);
  }, [key]);
  useEffect(() => () => report.current?.(null), []);
}
