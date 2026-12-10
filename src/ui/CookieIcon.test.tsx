import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CookieIcon } from "./CookieIcon";

describe("CookieIcon", () => {
  it("is decorative", () => {
    const html = renderToStaticMarkup(<CookieIcon />);
    expect(html).toContain('src="/sprites/cookie.png"');
    expect(html).toContain('alt=""');
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain("role=");
    expect(html).not.toContain("aria-label");
    expect(html).not.toContain("🍪");
  });
  it("renders 16px at 1x and 32px at 2x, pixelated", () => {
    const one = renderToStaticMarkup(<CookieIcon />);
    expect(one).toContain('width="16"');
    expect(one).toContain('height="16"');
    expect(one).toContain("image-rendering:pixelated");
    const two = renderToStaticMarkup(<CookieIcon size={2} />);
    expect(two).toContain('width="32"');
    expect(two).toContain('height="32"');
    expect(renderToStaticMarkup(<CookieIcon size={1} />)).toBe(one);
  });
});
