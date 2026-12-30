import { describe, expect, it } from "vitest";
import type { Scene } from "@/lib/sprites/scene-spots";
import { sceneLabels } from "./scene";

const scene = (id: string, key = "scene.tet"): Scene => ({ id, key, x: 0, y: 0, w: 96, h: 128 });

describe("sceneLabels (SIM-308)", () => {
  it("one of a kind keeps its label, also beside another kind", () => {
    expect(sceneLabels([scene("a"), scene("b", "scene.tet.bench")])).toEqual({
      a: "Step into the Tết corner",
      b: "Sit on the Tết bamboo bench",
    });
    expect(sceneLabels([])).toEqual({});
  });

  it("numbers a kind placed more than once, in list order", () => {
    expect(sceneLabels([scene("b"), scene("c", "scene.tet.bench"), scene("a")])).toEqual({
      b: "Step into the Tết corner 1",
      c: "Sit on the Tết bamboo bench",
      a: "Step into the Tết corner 2",
    });
  });
});
