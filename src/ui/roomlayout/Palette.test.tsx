import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PaletteEntry } from "@/lib/layout-editor/palette";
import { Palette } from "./Palette";

const e = (name: string, sprite: string): PaletteEntry => ({
  sprite,
  name,
  kind: "fixture",
  group: "g",
  directional: false,
});
const groups = [
  { group: "Seats", entries: [e("Bàn", "desk.single"), e("Chair", "chair")] },
  { group: "Doors", entries: [e("Door", "door")] },
];
const render = (over: Partial<Parameters<typeof Palette>[0]> = {}) =>
  renderToStaticMarkup(
    <Palette
      groups={groups}
      armed={null}
      disabled={false}
      status="ready"
      onRetry={() => {}}
      onArm={() => {}}
      {...over}
    />,
  );

describe("Palette search", () => {
  it("renders a labelled search input", () => {
    const html = render();
    expect(html).toContain('<label for="palette-search"');
    expect(html).toContain("Search items");
    expect(html).toContain('id="palette-search"');
    expect(html).toContain('type="text"');
  });

  it("input comes before the entry buttons and no tabindex is above 0", () => {
    const html = render();
    expect(html.indexOf("<input")).toBeLessThan(html.indexOf("<button"));
    expect(html).not.toMatch(/tabindex="[1-9]/i);
  });

  it("clear button only when a query is set", () => {
    expect(render()).not.toContain('aria-label="Clear search"');
    expect(render({ initialQuery: "door" })).toContain('aria-label="Clear search"');
  });

  it("filters entries and shows No items match when nothing matches", () => {
    const some = render({ initialQuery: "ban" });
    expect(some).toContain("Bàn");
    expect(some).not.toContain("Door");
    const none = render({ initialQuery: "zzz" });
    expect(none).toContain("No items match");
    expect(render()).not.toContain("No items match");
    expect(render({ groups: [], status: "loading" })).not.toContain("No items match");
  });

  it("armed entry keeps aria-pressed", () => {
    expect(render({ armed: "door" })).toContain('aria-pressed="true"');
  });
});
