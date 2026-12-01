export type Sidebar = "collapsed" | "expanded";

export const SIDEBAR_STORAGE_KEY = "simap.sidebar";

/** Viewport width (px) from which the sidebar is expanded when the member has made no choice (= --breakpoint-xl). */
export const SIDEBAR_EXPAND_MIN_WIDTH = 1280;

export function parseSidebar(value: string | null | undefined): Sidebar | null {
  return value === "collapsed" || value === "expanded" ? value : null;
}

export function defaultCollapsed(width: number): boolean {
  return width < SIDEBAR_EXPAND_MIN_WIDTH;
}

export function resolveSidebar(stored: Sidebar | null, width: number): Sidebar {
  return stored ?? (defaultCollapsed(width) ? "collapsed" : "expanded");
}

type ReadStorage = Pick<Storage, "getItem">;
type WriteStorage = Pick<Storage, "setItem">;

export function readStoredSidebar(storage: ReadStorage): Sidebar | null {
  try {
    return parseSidebar(storage.getItem(SIDEBAR_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function writeStoredSidebar(storage: WriteStorage, value: Sidebar): void {
  try {
    storage.setItem(SIDEBAR_STORAGE_KEY, value);
  } catch {
    // Storage can be blocked (private mode); the choice then lasts for this page only.
  }
}

/** Applies a toggle click: sets `data-nav`, then stores it. Reading the `localStorage` global can throw too, so it is fetched inside the try. */
export function applySidebarChoice(
  root: { dataset: Record<string, string | undefined> },
  getStorage: () => WriteStorage,
  next: Sidebar,
): void {
  root.dataset.nav = next;
  try {
    writeStoredSidebar(getStorage(), next);
  } catch {
    // Blocked storage: the choice lasts for this page only.
  }
}

/** Inline script run in <head> before paint: sets `data-nav` from a stored choice; with none it sets nothing (CSS default). */
export const SIDEBAR_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem(${JSON.stringify(
  SIDEBAR_STORAGE_KEY,
)});if(s==="collapsed"||s==="expanded"){document.documentElement.dataset.nav=s}}catch(e){}})();`;
