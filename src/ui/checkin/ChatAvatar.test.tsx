import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { derivedChoice } from "@/lib/sprites/pixel-look";
import { ChatAvatar, showsPhoto } from "./ChatAvatar";

const look = derivedChoice("m1");

describe("ChatAvatar", () => {
  it("renders an img when a URL is set", () => {
    const html = renderToStaticMarkup(<ChatAvatar photoUrl="blob:a" atlas={null} look={look} />);
    expect(html).toContain('<img src="blob:a" alt="" width="32" height="32"');
    expect(html).toContain("rounded-full");
    expect(html).toContain("object-cover");
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain("<canvas");
  });
  it("renders the pixel head without a URL", () => {
    const html = renderToStaticMarkup(<ChatAvatar photoUrl={null} atlas={null} look={look} />);
    expect(html).toContain("bg-tile");
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain("<img");
  });
  it("showsPhoto falls back after the URL failed and retries a new URL", () => {
    expect(showsPhoto(null, null)).toBe(false);
    expect(showsPhoto("blob:a", null)).toBe(true);
    expect(showsPhoto("blob:a", "blob:a")).toBe(false);
    expect(showsPhoto("blob:b", "blob:a")).toBe(true);
  });
});
