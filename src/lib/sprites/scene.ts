/**
 * Scene items (LAY-07): large fixtures with a backdrop. Pure code.
 */

/** The library key of the Tết corner (LAY-07 *Scene items: Tết corner*). */
export const SCENE_TET_KEY = "scene.tet";

/** The library key of the Tết bamboo bench (LAY-07 *Scene items: Tết bamboo bench*). */
export const SCENE_TET_BENCH_KEY = "scene.tet.bench";

/** Every scene item. */
export const SCENE_KEYS: readonly string[] = [SCENE_TET_KEY, SCENE_TET_BENCH_KEY];

export const isSceneKey = (key: string): boolean => SCENE_KEYS.includes(key);
