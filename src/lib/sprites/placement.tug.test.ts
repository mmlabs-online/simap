import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { TugOpponentId } from "@/lib/tug/rules";
import type { RoomLayout } from "./layout";
import { buildDrawList } from "./placement";
import type { SpriteManifest } from "./types";

const manifest = JSON.parse(
  readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
) as SpriteManifest;

const layout: RoomLayout = {
  w: 8,
  h: 6,
  floors: [],
  seats: [],
  fixtures: [
    { id: "a", sprite: "machine.tug", x: 1, y: 2, rotation: 0 },
    { id: "b", sprite: "machine.tug", x: 3, y: 2, rotation: 0 },
  ],
};
const screens = new Map<string, TugOpponentId>([["1,2", "buffalo"]]);
const keys = (list: ReturnType<typeof buildDrawList>) =>
  list.ops.flatMap((op) => (op.type === "frame" ? [op.key] : []));
const build = (tugScreens?: ReadonlyMap<string, TugOpponentId>, m = manifest) =>
  buildDrawList(layout, {}, m, undefined, undefined, { depth: true, tugScreens });

describe("buildDrawList tugScreens", () => {
  it("puts the opponent on that machine only, and the occluders follow", () => {
    const list = build(screens);
    expect(keys(list)).toEqual(["machine.tug.on.buffalo", "machine.tug"]);
    expect(
      (list.occluders ?? []).flatMap((o) => (o.op.type === "frame" ? [o.op.key] : [])),
    ).toEqual(["machine.tug.on.buffalo", "machine.tug"]);
  });

  it("is the same list as before without the option or with every screen free", () => {
    expect(keys(build())).toEqual(["machine.tug", "machine.tug"]);
    expect(build(new Map())).toEqual(build());
  });

  it("falls back to the free machine for an atlas without the frame", () => {
    const { "machine.tug.on.buffalo": _, ...frames } = manifest.frames;
    expect(keys(build(screens, { ...manifest, frames }))).toEqual(["machine.tug", "machine.tug"]);
  });
});
