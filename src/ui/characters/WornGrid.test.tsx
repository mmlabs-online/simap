import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { wornGrid } from "../portal/pixel-look-preview";
import { realAtlas } from "../portal/test-look";
import { charactersCopy } from "../copy/characters";
import { WornGrid } from "./WornGrid";

const copy = charactersCopy.upload.worn;
const look = {
  skin: "#e8b48f",
  hair: "#442200",
  style: "1",
  top: { item: null, colour: "#336699" },
  pants: null,
  face: null,
  headwear: null,
  hand: null,
} as never;

describe("WornGrid", () => {
  it("ready: two tables (1x, 2x), 4 rows x 7 columns, row and column headers, decorative canvases", () => {
    const grid = wornGrid(realAtlas.manifest, look);
    const html = renderToStaticMarkup(<WornGrid state="ready" atlas={realAtlas} grid={grid} />);
    expect(html.match(/<table/g)).toHaveLength(2);
    expect(html).toContain(copy.caption(1));
    expect(html).toContain(copy.caption(2));
    expect(html.match(/<th scope="col"/g)).toHaveLength(14);
    expect(html.match(/<th scope="row"/g)).toHaveLength(8);
    expect(html.match(/<canvas/g)).toHaveLength(56);
    expect(html).not.toContain('role="img"');
    expect(html.match(/aria-hidden="true"/g)).toHaveLength(56);
    expect(html).toContain(copy.dirs.w);
    expect(html).toContain(copy.poses.walk3);
  });

  it("loading shows aria-busy placeholders; failed and unavailable show their text", () => {
    const loading = renderToStaticMarkup(<WornGrid state="loading" atlas={null} grid={null} />);
    expect(loading).toContain('aria-busy="true"');
    expect(loading).toContain(copy.loading);
    expect(loading.match(/<table/g)).toHaveLength(1);
    expect(loading).not.toContain("<canvas");
    for (const state of ["failed", "unavailable", "unchecked"] as const) {
      const html = renderToStaticMarkup(<WornGrid state={state} atlas={null} grid={null} />);
      expect(html).toContain(copy[state]);
      expect(html).not.toContain("<table");
    }
    expect(renderToStaticMarkup(<WornGrid state="none" atlas={null} grid={null} />)).toBe("");
  });
});
