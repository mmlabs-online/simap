import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  OFFICE_ATLAS_VERSION,
  OFFICE_ATLAS_WIDTH,
  SCENE_PROPS,
  officeSceneImageUrl,
} from "./officeScene";

describe("officeScene frames", () => {
  it("match public/sprites/office.json and the atlas width", () => {
    const atlas = JSON.parse(readFileSync("public/sprites/office.json", "utf8")) as {
      frames: Record<string, { x: number; y: number; w: number; h: number }>;
    };
    for (const p of SCENE_PROPS) {
      const f = atlas.frames[p.frame];
      expect({ x: f?.x, y: f?.y, w: f?.w, h: f?.h }).toEqual({ x: p.x, y: p.y, w: p.w, h: p.h });
    }
    const png = readFileSync("public/sprites/office.png");
    expect(png.readUInt32BE(16)).toBe(OFFICE_ATLAS_WIDTH);
  });
});

describe("officeScene atlas version", () => {
  it("OFFICE_ATLAS_VERSION equals public/sprites/office.json meta.version", () => {
    const atlas = JSON.parse(readFileSync("public/sprites/office.json", "utf8")) as {
      meta: { version: string };
    };
    // On failure: set OFFICE_ATLAS_VERSION in officeScene.ts to the value on the left.
    expect(atlas.meta.version).toBe(OFFICE_ATLAS_VERSION);
  });

  it("officeSceneImageUrl URL-encodes the version", () => {
    expect(officeSceneImageUrl()).toBe(
      `/sprites/office.png?v=${encodeURIComponent(OFFICE_ATLAS_VERSION)}`,
    );
  });
});
