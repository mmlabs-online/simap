import { spawnTile } from "@/lib/presence/spawn";
import { fnv1a } from "@/lib/sprites/avatar";
import { registrySpecs } from "@/lib/sprites/item-spec";
import type { RoomLayout } from "@/lib/sprites/layout";
import { walkGrid } from "@/lib/sprites/walk-path";

/** A 10 x 7 lobby: one door on the left wall, a U-shaped lounge (a sofa and two vertical ones, SIM-252), a plant, no seats (PRE-16). */
export const LOBBY_LAYOUT: RoomLayout = {
  w: 10,
  h: 7,
  floors: [{ sprite: "floor.wood", x: 0, y: 0, w: 10, h: 7 }],
  seats: [],
  fixtures: [
    { id: "door", sprite: "door", x: 0, y: 2, rotation: 0 },
    { id: "sofa", sprite: "sofa", x: 6, y: 4, rotation: 0 },
    { id: "sofa-e", sprite: "sofa", x: 5, y: 5, rotation: 90 },
    { id: "sofa-w", sprite: "sofa", x: 8, y: 5, rotation: 270 },
    { id: "plant", sprite: "plant.large", x: 8, y: 0, rotation: 0 },
  ],
};

/** BUG-044: `LOBBY_LAYOUT` with two plants that close the tiles above the door off from the floor. */
export const POCKET_LOBBY_LAYOUT: RoomLayout = {
  ...LOBBY_LAYOUT,
  fixtures: [
    ...LOBBY_LAYOUT.fixtures,
    { id: "pocket-n", sprite: "plant.large", x: 1, y: 0, rotation: 0 },
    { id: "pocket-s", sprite: "plant.large", x: 1, y: 1, rotation: 0 },
  ],
};

/** A member id that picks the first of the four door entries, which is the closed-off one on `POCKET_LOBBY_LAYOUT`. */
export function pocketMemberId(): string {
  let n = 0;
  while (fnv1a(`lobby-demo-${n}`) % 4 !== 0) n++;
  return `lobby-demo-${n}`;
}

export const LOBBY_NAMES = [
  "Nguyễn Thị Hằng",
  "Trần Đức Anh",
  "Lê Hoàng Minh",
  "Phạm Thu Trang",
  "Võ Quốc Bảo",
];

/** Member ids for the names above, chosen so that the first two get different spawn tiles on `LOBBY_LAYOUT`. */
export function lobbyIds(): string[] {
  const grid = walkGrid(LOBBY_LAYOUT, registrySpecs);
  const key = (id: string) => JSON.stringify(spawnTile(grid, id));
  const ids: string[] = [];
  for (let n = 0; ids.length < LOBBY_NAMES.length && n < 500; n++) {
    const id = `lobby-demo-${n}`;
    if (ids.length === 1 && key(id) === key(ids[0])) continue;
    ids.push(id);
  }
  return ids;
}
