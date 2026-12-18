import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CookieShortcutCards } from "./ShortcutCards";

const html = renderToStaticMarkup(<CookieShortcutCards />);
const anchors = [...html.matchAll(/<a [^>]*>[\s\S]*?<\/a>/g)].map((m) => m[0]);

describe("CookieShortcutCards", () => {
  it("renders two anchors with hrefs /missions/ranking and /missions/rules", () => {
    expect(anchors).toHaveLength(2);
    expect(anchors[0]).toContain('href="/missions/ranking"');
    expect(anchors[0]).toContain("Cookie ranking");
    expect(anchors[0]).toContain("Richest and top of the week");
    expect(anchors[1]).toContain('href="/missions/rules"');
    expect(anchors[1]).toContain("Cookie rules");
    expect(anchors[1]).toContain("How to earn and spend");
  });

  it("cards are whole-card links with size and focus classes", () => {
    expect(html).toMatch(/<nav [^>]*aria-label="Cookie shortcuts"/);
    expect(html).toContain("grid-cols-1");
    expect(html).toContain("sm:grid-cols-2");
    for (const a of anchors) {
      expect(a).toContain("min-h-16");
      expect(a).toContain("focus-visible:outline-2");
    }
    expect(anchors[0]).toContain('src="/sprites/trophy.png"');
    expect(anchors[1]).toContain('src="/sprites/cookie.png"');
    for (const img of html.match(/<img[^>]*>/g)!) {
      expect(img).toContain('alt=""');
      expect(img).toContain('aria-hidden="true"');
    }
  });
});
