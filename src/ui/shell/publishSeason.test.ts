import { describe, expect, it } from "vitest";
import { SEASON_LAST_ORG_KEY, seasonCacheKey } from "@/lib/season";
import { publishSeason, SEASON_PUBLISH_EVENT } from "./publishSeason";

const ORG = "0a1b2c3d-1111-4222-8333-444455556666";

function env() {
  const map = new Map<string, string>();
  const events: Event[] = [];
  return {
    map,
    events,
    env: {
      storage: {
        getItem: (k: string) => map.get(k) ?? null,
        setItem: (k: string, v: string) => void map.set(k, v),
        removeItem: (k: string) => void map.delete(k),
      },
      root: { dataset: {} as Record<string, string | undefined> },
      win: { dispatchEvent: (e: Event) => (events.push(e), true) },
    },
  };
}

describe("publishSeason", () => {
  it("writes cache and .last, sets data-season, dispatches SEASON_PUBLISH_EVENT; null removes", () => {
    const t = env();
    publishSeason(ORG, "christmas", t.env);
    expect(t.map.get(seasonCacheKey(ORG))).toBe("christmas");
    expect(t.map.get(SEASON_LAST_ORG_KEY)).toBe(ORG);
    expect(t.env.root.dataset.season).toBe("christmas");
    expect(t.events[0].type).toBe(SEASON_PUBLISH_EVENT);
    expect((t.events[0] as CustomEvent).detail).toEqual({ orgId: ORG, season: "christmas" });

    publishSeason(ORG, null, t.env);
    expect(t.map.has(seasonCacheKey(ORG))).toBe(false);
    expect("season" in t.env.root.dataset).toBe(false);
    expect(t.events.length).toBe(2);
  });
});
