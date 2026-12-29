import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PlayingCard } from "./PlayingCard";

describe("PlayingCard", () => {
  it("is 64 px wide by default and keeps 5:7 at any width", () => {
    const html = renderToStaticMarkup(<PlayingCard card="AS" />);
    expect(html).toContain('width="64"');
    expect(html).toContain('height="89.6"');
    expect(html).toContain('data-card="AS"');
    expect(renderToStaticMarkup(<PlayingCard card="AS" width={44} />)).toContain('height="61.6"');
  });

  it("draws the back for null", () => {
    expect(renderToStaticMarkup(<PlayingCard card={null} />)).toContain('data-card="back"');
  });

  it("is an image with a label, hidden without one", () => {
    const named = renderToStaticMarkup(<PlayingCard card="QH" label="Queen of hearts" />);
    expect(named).toContain('role="img"');
    expect(named).toContain('aria-label="Queen of hearts"');
    expect(named).not.toContain("aria-hidden");
    const plain = renderToStaticMarkup(<PlayingCard card="QH" />);
    expect(plain).toContain('aria-hidden="true"');
    expect(plain).not.toContain("role=");
  });
});
