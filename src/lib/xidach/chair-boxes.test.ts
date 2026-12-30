import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { characterOps, type CharacterLook, type Pose } from "@/lib/sprites/character";
import { followPetPainter, petPainters } from "@/lib/sprites/depth";
import { registrySpecs } from "@/lib/sprites/item-spec";
import type { Motion } from "@/lib/sprites/move";
import { offSeatRests, petRestFrame, type PetRests } from "@/lib/sprites/pet-follow";
import { isFlyingPet, ZZZ_FRAME_MS, type PetRest } from "@/lib/sprites/pet";
import type { Rect } from "@/lib/sprites/placement";
import type { SpriteManifest } from "@/lib/sprites/types";
import { walkerOps } from "@/lib/sprites/walk";
import { walkGrid } from "@/lib/sprites/walk-path";
import { BUNDLED_ITEMS, PET_IDS } from "@/lib/sprites/wardrobe";
import { sheetFrames } from "@/lib/sprites/wardrobe-sheet-frames";
import { wardrobeTemplate } from "@/lib/sprites/wardrobe-template";
import { XIDACH_CHAIRS, XIDACH_LARGE_KEY } from "@/lib/sprites/xidach";
import { screenRect } from "@/lib/sprites/zoom";
import { cardBoxes } from "./table-art";

// GAM-16: nothing drawn for a person or pet resting at the set may lie on a card place, at any zoom.

const atlas: SpriteManifest = JSON.parse(
  readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
);
const TILE = 32;
const meets = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const setRect = (x: number, y: number) => ({ x: x * TILE, y: y * TILE, w: 7 * TILE, h: 5 * TILE });

/** The boxes that lie on a card place at some zoom from 0.5 to 4, on a map with headroom above the room. */
function onCards(boxes: readonly (Rect & { what: string })[], table: Rect): string[] {
  const unique = new Map(boxes.map((b) => [`${b.x},${b.y},${b.w},${b.h}`, b]));
  const bounds = { x: 0, y: -16 };
  const bad: string[] = [];
  for (let tenths = 5; tenths <= 40; tenths++) {
    const zoom = tenths / 10;
    const screen = (r: Rect): Rect => {
      const s = screenRect(r, bounds, zoom);
      return { x: s.left, y: s.top, w: s.width, h: s.height };
    };
    const cards = cardBoxes(table).map(screen);
    for (const b of unique.values()) {
      if (cards.some((c) => meets(screen(b), c))) bad.push(`${b.what} at ${zoom}`);
    }
  }
  return bad.slice(0, 10);
}

const styles = [
  ...new Set(
    Object.keys(atlas.frames).flatMap((k) => {
      const m = /^avatar\.hair\.(\d+)\./.exec(k);
      return m ? [Number(m[1])] : [];
    }),
  ),
];
const tops = BUNDLED_ITEMS.filter((i) => i.slot === "outfit" || i.slot === "top").map((i) => i.id);
const hats = BUNDLED_ITEMS.filter((i) => i.slot === "headwear");
const faces = BUNDLED_ITEMS.filter((i) => i.slot === "face").map((i) => i.id);

const poses = (dir: Pose["dir"]): Pose[] => [
  { anim: "sit", dir, frame: 0 },
  { anim: "sit", dir, frame: 0, blink: true },
  { anim: "type", dir, frame: 1 },
  ...(dir === "s"
    ? [0, 1].map((frame): Pose => ({ anim: "sitwave", dir, frame }))
    : ([] as Pose[])),
];

const plain: CharacterLook = {
  skin: "#c58c66",
  hair: "#222222",
  style: 0,
  top: null,
  pants: null,
  face: null,
  headwear: null,
  hand: null,
};

/** Every frame box of seven sitters in `looks`, on the set at `table`. */
function sitters(manifest: SpriteManifest, table: Rect, looks: readonly CharacterLook[]) {
  return XIDACH_CHAIRS.flatMap((c, chair) =>
    looks.flatMap((character) =>
      poses(c.dir).flatMap((pose) =>
        walkerOps(
          manifest,
          { seed: "s", look: null, character },
          pose,
          table.x / TILE + c.x,
          table.y / TILE + c.y,
        ).map((o) => ({ x: o.x, y: o.y, w: o.w, h: o.h, what: `chair ${chair} ${o.key}` })),
      ),
    ),
  );
}

describe("people on the chairs cover no card", () => {
  const table = setRect(3, 3);

  it("with every bundled hat, hair style, face and outfit, in every sitting pose", () => {
    expect(styles.length).toBeGreaterThan(1);
    expect(hats.length).toBeGreaterThan(1);
    const looks: CharacterLook[] = [null, ...hats].flatMap((hat) =>
      styles.map((style, i) => {
        const top = tops[i % tops.length]!;
        return {
          ...plain,
          style,
          top: { item: top, colour: "#ffffff" },
          pants: { item: top, colour: "#ffffff" },
          face: faces[i % faces.length]!,
          headwear: hat ? { item: hat.id, hairMode: hat.hairMode! } : null,
        };
      }),
    );
    const boxes = sitters(atlas, table, [plain, ...looks]);
    expect(boxes.some((b) => b.what.includes("headwear"))).toBe(true);
    expect(onCards(boxes, table)).toEqual([]);
  });

  it("with an uploaded top, headwear and face that fill every cell", () => {
    const item = "u-00000000-0000-4000-8000-000000000001-1";
    const frames = { ...atlas.frames };
    for (const slot of ["top", "headwear", "face"] as const) {
      const all = new Set(wardrobeTemplate(slot).cells.map((c) => c.suffix));
      Object.assign(frames, sheetFrames(slot, `avatar.${slot}.${item}`, atlas, all));
    }
    const manifest = { ...atlas, frames };
    const look: CharacterLook = {
      ...plain,
      top: { item, colour: "#ffffff" },
      pants: { item, colour: "#ffffff" },
      face: item,
      headwear: { item, hairMode: "full" },
    };
    for (const c of XIDACH_CHAIRS) {
      const keys = characterOps(look, poses(c.dir)[0]!, manifest).map((o) => o.key);
      for (const slot of ["top", "headwear", "face"])
        expect(keys.some((k) => k.startsWith(`avatar.${slot}.${item}.`))).toBe(true);
    }
    expect(onCards(sitters(manifest, table, [look]), table)).toEqual([]);
  });
});

describe("the sitters' pets cover no card", () => {
  const pets = PET_IDS.map((id) => `pet.${id}`).filter((p) => !isFlyingPet(p));

  it.each([
    ["in the middle", 3, 3, 14, 12],
    ["at the left wall", 0, 3, 14, 12],
    ["at the right wall", 7, 3, 14, 12],
    ["at the top wall", 3, 0, 14, 12],
    ["at the bottom wall", 3, 7, 14, 12],
    ["in a room of its own size", 0, 0, 7, 5],
  ])("%s, sitting and asleep, also with the side tiles taken", (_, x, y, w, h) => {
    const table = setRect(x, y);
    const grid = walkGrid(
      {
        w,
        h,
        floors: [],
        seats: [],
        fixtures: [{ id: "t", sprite: XIDACH_LARGE_KEY, x, y, rotation: 0 }],
      },
      registrySpecs,
    );
    const owners = (pet: string): Motion[] =>
      XIDACH_CHAIRS.map((c, chair) => ({
        memberId: `m${chair}`,
        seatId: null,
        spawn: { x: 0, y: 0 },
        who: { seed: `m${chair}`, look: null, pet },
        rest: { kind: "sit", tile: { x: x + c.x, y: y + c.y }, dir: c.dir, chair },
        walk: null,
        held: null,
        latched: null,
        stepAt: 0,
      }));
    /** Seat pets on the tiles round each chair: none, one side of each, or all of them. */
    const around = XIDACH_CHAIRS.map((c) =>
      [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ].map(([dx, dy]) => ({ x: x + c.x + dx!, y: y + c.y + dy! })),
    );
    const taken = [[], ...[0, 1, 2, 3].map((i) => around.map((a) => a[i]!)), around.flat()].map(
      (tiles): PetRests =>
        Object.fromEntries(
          tiles.map((t, i) => [
            `r${i}`,
            { tileX: t.x, tileY: t.y, dx: 0, prefix: "pet.corgi" } as PetRest,
          ]),
        ),
    );
    const boxes: (Rect & { what: string })[] = [];
    let beside = 0;
    for (const pet of pets) {
      for (const rests of taken) {
        const motions = owners(pet);
        const at = offSeatRests(motions, grid, rests);
        for (const m of motions) {
          const rest = at[m.memberId]!;
          if (rest.dx === 0) beside += 1;
          const painters = [
            ...followPetPainter(atlas, "p", pet, petRestFrame(m, rest)!, []),
            ...[0, 1, 2].flatMap((f) => petPainters(atlas, rest, true, [], f * ZZZ_FRAME_MS)),
          ];
          expect(painters.length, pet).toBeGreaterThan(3);
          for (const p of painters) {
            for (const o of p.ops) {
              boxes.push({ x: o.x, y: o.y, w: o.w, h: o.h, what: `${pet} ${m.memberId} ${p.id}` });
            }
          }
        }
      }
    }
    expect(beside).toBeGreaterThan(0);
    expect(boxes.some((b) => b.h === 48)).toBe(true);
    expect(onCards(boxes, table)).toEqual([]);
  });
});
