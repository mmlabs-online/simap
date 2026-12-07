import {
  applySeasonToRoot,
  commitSeason,
  recheckDue,
  seasonFromStorageEvent,
  type Season,
} from "@/lib/season";
import { SEASON_PUBLISH_EVENT } from "./publishSeason";

type Listener = (e: any) => void;
type Target = {
  addEventListener(type: string, fn: Listener): void;
  removeEventListener(type: string, fn: Listener): void;
};

export type SeasonSyncDeps = {
  orgId: string;
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  root: { dataset: Record<string, string | undefined> };
  win: Target;
  doc: Target & { visibilityState: string };
  /** `undefined` = no usable answer (error, bad body): keep the current season. */
  fetchSetting: (signal: AbortSignal) => Promise<Season | null | undefined>;
  now: () => number;
};

/**
 * Keeps this tab's season current for one org (OQ-105): follows other tabs through storage events and re-reads the
 * setting when the tab becomes visible again, at most every 5 minutes. No retry, no polling.
 */
export function createSeasonSync(deps: SeasonSyncDeps) {
  const { orgId, storage, root, win, doc } = deps;
  let lastReadAt = deps.now();
  let inflight: AbortController | null = null;
  let dead = false;

  const abort = () => {
    inflight?.abort();
    inflight = null;
  };

  const onStorage = (e: StorageEvent) => {
    const hit = seasonFromStorageEvent(orgId, e, e.storageArea === storage);
    if (hit) applySeasonToRoot(root, hit.season);
  };

  const onPublish = (e: CustomEvent<{ orgId: string }>) => {
    if (e.detail?.orgId !== orgId) return;
    abort();
    lastReadAt = deps.now();
  };

  const onVisible = () => {
    if (doc.visibilityState !== "visible" || inflight || !recheckDue(lastReadAt, deps.now()))
      return;
    const ctl = new AbortController();
    inflight = ctl;
    deps.fetchSetting(ctl.signal).then(
      (season) => {
        if (dead || inflight !== ctl) return;
        inflight = null;
        lastReadAt = deps.now();
        if (season !== undefined) commitSeason({ storage, root }, orgId, season);
      },
      () => {
        if (inflight !== ctl) return;
        inflight = null;
        lastReadAt = deps.now(); // no retry before the next interval
      },
    );
  };

  return {
    start() {
      win.addEventListener("storage", onStorage as Listener);
      win.addEventListener(SEASON_PUBLISH_EVENT, onPublish as Listener);
      doc.addEventListener("visibilitychange", onVisible);
    },
    stop() {
      dead = true;
      abort();
      win.removeEventListener("storage", onStorage as Listener);
      win.removeEventListener(SEASON_PUBLISH_EVENT, onPublish as Listener);
      doc.removeEventListener("visibilitychange", onVisible);
    },
  };
}
