import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { XidachOverlay } from "./XidachOverlay";

const at = { x: 10, y: 20, w: 104, h: 44 };
const html = (button: "open" | "join" | null) =>
  renderToStaticMarkup(<XidachOverlay at={at} button={button} onPress={() => {}} />);

describe("XidachOverlay", () => {
  it.each([
    ["open", "Open a round", "Open a round of xì dách"],
    ["join", "Join", "Join the xì dách round"],
  ] as const)("%s: a dialog button whose name has its text", (button, visible, name) => {
    const out = html(button);
    expect(out).toContain("<button");
    expect(out).toContain('aria-haspopup="dialog"');
    expect(out).toContain('data-map-xidach=""');
    expect(out).toContain(`aria-label="${name}"`);
    expect(out).toContain(`>${visible}</span>`);
    expect(name).toContain(visible);
  });

  it("renders nothing without a button", () => {
    expect(html(null)).toBe("");
  });
});
