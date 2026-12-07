import { commitSeasonState, type SeasonState } from "@/lib/season";

/** Fired in the tab that saved a season, so the tab's own sync drops an in-flight re-check (storage events skip it). */
export const SEASON_PUBLISH_EVENT = "simap:season-publish";

export type PublishEnv = {
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  root: { dataset: Record<string, string | undefined> };
  win: { dispatchEvent(e: Event): boolean };
};

/** The Admin's save (season and effects): apply at once, cache for first paint and other tabs, and tell this tab's sync. */
export function publishSeason(
  orgId: string,
  state: SeasonState,
  env: PublishEnv = { storage: localStorage, root: document.documentElement, win: window },
) {
  commitSeasonState(env, orgId, state, { last: true });
  env.win.dispatchEvent(
    new CustomEvent(SEASON_PUBLISH_EVENT, {
      detail: { orgId, season: state.season, effects: state.effects },
    }),
  );
}
