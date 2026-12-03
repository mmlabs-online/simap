/** Red dot on the favicon (D130): swaps the href of the page's icon links. No globals, so it is testable with fakes. */
export const BADGE_ICON_HREF = "/icon-badge.svg";

const BASE_ATTR = "data-simap-icon-base";

export type IconLinkLike = {
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
};
export type HeadLike = { querySelectorAll(selector: string): ArrayLike<IconLinkLike> };

/**
 * on: every `link[rel~="icon"]` points at the badge icon and remembers its original href once;
 * off: the original href is restored. Never creates a link; any DOM error is swallowed (the title prefix still works).
 */
export function applyFaviconBadge(head: HeadLike, on: boolean): void {
  try {
    const links = head.querySelectorAll('link[rel~="icon"]');
    for (let i = 0; i < links.length; i++) {
      const link = links[i];
      if (on) {
        const href = link.getAttribute("href");
        if (href === BADGE_ICON_HREF) continue;
        if (href !== null && link.getAttribute(BASE_ATTR) === null)
          link.setAttribute(BASE_ATTR, href);
        link.setAttribute("href", BADGE_ICON_HREF);
      } else {
        const base = link.getAttribute(BASE_ATTR);
        if (base === null) continue;
        link.setAttribute("href", base);
        link.removeAttribute(BASE_ATTR);
      }
    }
  } catch {
    // The favicon is a nicety.
  }
}
