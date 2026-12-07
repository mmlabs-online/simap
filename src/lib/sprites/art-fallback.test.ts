import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { withArtFallbacks } from "./art-fallback";
import { buildDrawList } from "./placement";
import { REGISTRY } from "./registry";
import type { RoomLayout, Rotation } from "./layout";
import type { SpriteManifest } from "./types";

const committed = JSON.parse(
  readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
) as SpriteManifest;
const DIRS = ["n", "e", "s", "w"] as const;

describe("withArtFallbacks (GAME-026)", () => {
  it("fills chair.public.<d> from chair.office.<d> with the registry blocks flag", () => {
    expect(committed.frames["chair.public.s"]).toBeUndefined();
    const m = withArtFallbacks(committed);
    for (const d of DIRS)
      expect(m.frames[`chair.public.${d}`]).toEqual({
        ...committed.frames[`chair.office.${d}`],
        blocks: REGISTRY[`chair.public.${d}`].blocks,
      });
    expect(m.frames["chair.public.s"].blocks).toBe(true);
  });

  it("does not mutate the input", () => {
    const before = JSON.stringify(committed);
    withArtFallbacks(committed);
    expect(JSON.stringify(committed)).toBe(before);
  });

  it("keeps an own frame, replaces a placeholder one, and adds nothing without a source", () => {
    const own = { ...committed.frames["chair.office.s"], x: 1, y: 2 };
    const m = withArtFallbacks({
      ...committed,
      frames: { ...committed.frames, "chair.public.s": own },
      meta: { generator: "t", version: "1", sources: { "chair.public.s": "map" } },
    });
    expect(m.frames["chair.public.s"]).toBe(own);
    const ph = withArtFallbacks({
      ...committed,
      frames: { ...committed.frames, "chair.public.s": own },
      meta: { generator: "t", version: "1", sources: { "chair.public.s": "placeholder" } },
    });
    expect(ph.frames["chair.public.s"].x).toBe(committed.frames["chair.office.s"].x);
    const { "chair.office.n": _n, ...rest } = committed.frames;
    expect(
      withArtFallbacks({ ...committed, frames: rest }).frames["chair.public.n"],
    ).toBeUndefined();
  });

  it("buildDrawList draws a chair.public fixture at each rotation with the chair.office pixels", () => {
    const m = withArtFallbacks(committed);
    const dirOf: Record<Rotation, (typeof DIRS)[number]> = { 0: "s", 90: "e", 180: "n", 270: "w" };
    for (const r of [0, 90, 180, 270] as const) {
      const layout: RoomLayout = {
        w: 6,
        h: 4,
        floors: [],
        seats: [],
        fixtures: [{ id: "f", sprite: "chair.public", x: 2, y: 1, rotation: r }],
      };
      const list = buildDrawList(layout, {}, m);
      const d = dirOf[r];
      const frames = list.ops.filter((o) => o.type === "frame");
      expect(frames.map((o) => (o as { key: string }).key)).toEqual([`chair.public.${d}`]);
      expect(list.ops.some((o) => o.type === "placeholder")).toBe(false);
      expect(list.unknown).toEqual([]);
      const f = committed.frames[`chair.office.${d}`];
      const op = frames[0] as unknown as { w: number; h: number };
      expect([op.w, op.h]).toEqual([f.w, f.h]);
    }
  });
});
