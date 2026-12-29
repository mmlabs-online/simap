import { describe, expect, it } from "vitest";
import { REGISTRY } from "./registry";
import { SCENE_KEYS, SCENE_TET_KEY, isSceneKey } from "./scene";

describe("scene items (SIM-297)", () => {
  it("isSceneKey accepts scene.tet and refuses decor keys", () => {
    expect(isSceneKey(SCENE_TET_KEY)).toBe(true);
    expect(isSceneKey("decor.tet.mai")).toBe(false);
    expect(isSceneKey("scene.signin")).toBe(false);
  });

  it("every SCENE_KEYS entry is in the registry", () => {
    for (const key of SCENE_KEYS) expect(REGISTRY[key], key).toBeDefined();
  });
});
