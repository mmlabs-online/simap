import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  applyFaviconBadge,
  BADGE_ICON_HREF,
  type HeadLike,
  type IconLinkLike,
} from "./favicon-badge";

function link(href: string): IconLinkLike & { attrs: Map<string, string>; writes: number } {
  const attrs = new Map<string, string>([["href", href]]);
  return {
    attrs,
    writes: 0,
    getAttribute: (n) => attrs.get(n) ?? null,
    setAttribute(n, v) {
      this.writes++;
      attrs.set(n, v);
    },
    removeAttribute: (n) => void attrs.delete(n),
  };
}
const headOf = (links: IconLinkLike[]): HeadLike => ({ querySelectorAll: () => links });

describe("applyFaviconBadge", () => {
  it("on swaps every icon link to the badge and remembers the original", () => {
    const a = link("/icon.svg?x");
    const b = link("/favicon.ico");
    applyFaviconBadge(headOf([a, b]), true);
    expect(a.attrs.get("href")).toBe(BADGE_ICON_HREF);
    expect(b.attrs.get("href")).toBe(BADGE_ICON_HREF);
    expect(a.attrs.get("data-simap-icon-base")).toBe("/icon.svg?x");
    expect(b.attrs.get("data-simap-icon-base")).toBe("/favicon.ico");
  });

  it("off restores the original href and forgets it; on twice does not write again", () => {
    const a = link("/icon.svg");
    const head = headOf([a]);
    applyFaviconBadge(head, true);
    const writes = a.writes;
    applyFaviconBadge(head, true);
    expect(a.writes).toBe(writes);
    applyFaviconBadge(head, false);
    expect(a.attrs.get("href")).toBe("/icon.svg");
    expect(a.attrs.has("data-simap-icon-base")).toBe(false);
    applyFaviconBadge(head, false);
    expect(a.attrs.get("href")).toBe("/icon.svg");
  });

  it("a new icon link inserted after on is swapped on the next apply", () => {
    const links: IconLinkLike[] = [link("/icon.svg")];
    const head = headOf(links);
    applyFaviconBadge(head, true);
    const fresh = link("/icon.svg?v2");
    links.push(fresh);
    applyFaviconBadge(head, true);
    expect(fresh.attrs.get("href")).toBe(BADGE_ICON_HREF);
    applyFaviconBadge(head, false);
    expect(fresh.attrs.get("href")).toBe("/icon.svg?v2");
  });

  it("no icon link: does nothing; a throwing head is swallowed", () => {
    expect(() => applyFaviconBadge(headOf([]), true)).not.toThrow();
    const bad: HeadLike = {
      querySelectorAll: () => {
        throw new Error("boom");
      },
    };
    expect(() => applyFaviconBadge(bad, true)).not.toThrow();
  });

  it("public/icon-badge.svg contains the path of src/app/icon.svg and a red circle", () => {
    const base = readFileSync("src/app/icon.svg", "utf8");
    const badge = readFileSync("public/icon-badge.svg", "utf8");
    const d = /<path[^>]* d="([^"]+)"/.exec(base)?.[1];
    expect(d).toBeTruthy();
    expect(badge).toContain(`d="${d}"`);
    expect(badge).toMatch(/<circle[^>]*fill="#E5252A"/);
  });
});
