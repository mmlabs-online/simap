import { SCENE_TET_BENCH_KEY, SCENE_TET_KEY } from "@/lib/sprites/scene";
import type { Scene } from "@/lib/sprites/scene-spots";

/**
 * UI copy of the scene items' places (PRE-17), by library key. English (D36). The names stay fixed when an Admin renames
 * an item.
 */
export const sceneCopy: Readonly<Record<string, { label: string; full: string; checkIn: string }>> =
  {
    [SCENE_TET_KEY]: {
      label: "Step into the Tết corner",
      full: "The Tết corner is full",
      checkIn: "Check in to this room to step in",
    },
    [SCENE_TET_BENCH_KEY]: {
      label: "Sit on the Tết bamboo bench",
      full: "The Tết bamboo bench is full",
      checkIn: "Check in to this room to sit down",
    },
  };

/** The label of each scene's control by scene id; a kind placed more than once is numbered in list order. */
export function sceneLabels(scenes: readonly Scene[]): Record<string, string> {
  return Object.fromEntries(
    scenes.map((s) => {
      const same = scenes.filter((o) => o.key === s.key);
      const { label } = sceneCopy[s.key]!;
      return [s.id, same.length > 1 ? `${label} ${same.indexOf(s) + 1}` : label];
    }),
  );
}
