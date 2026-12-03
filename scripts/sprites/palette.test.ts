import { describe, expect, it } from "vitest";
import { create, fillRect } from "./raster.mjs";
import { formatListing, groups, listColours } from "./palette.mjs";

const fixture = () => {
  const img = create(4, 2);
  fillRect(img, 0, 0, 2, 2, "#e6e6e6");
  fillRect(img, 2, 0, 1, 1, "#ff0000");
  fillRect(img, 2, 1, 1, 1, "#00ff00");
  img.data.set([0, 255, 0, 128], (1 * 4 + 2) * 4);
  return img;
};

describe("palette", () => {
  it("listColours counts distinct RGBA, skips alpha 0, sorts by count desc then hex, tags light/mid/dark", () => {
    const l = listColours(fixture());
    expect(l.map((c) => [c.hex, c.alpha, c.count, c.tag])).toEqual([
      ["#e6e6e6", 255, 4, "light"],
      ["#00ff00", 128, 1, null],
      ["#ff0000", 255, 1, null],
    ]);
  });

  it("rect limits the listing; groups with cell 2 lists per frame (empty frames skipped) and row 2 per row band", () => {
    const img = fixture();
    expect(listColours(img, [2, 0, 2, 2]).map((c) => c.hex)).toEqual(["#00ff00", "#ff0000"]);
    const cells = groups(img, { cell: 2 });
    expect(cells.map((g) => g.label)).toEqual(["cell 0,0", "cell 1,0"]);
    expect(groups(img, { row: 1 }).map((g) => g.label)).toEqual(["row 0", "row 1"]);
    expect(groups(img).map((g) => g.label)).toEqual(["sheet"]);
  });

  it('formatListing prints "#rrggbbaa  <count>  <tag>" lines', () => {
    expect(formatListing(groups(fixture()))).toEqual([
      "# sheet",
      "#e6e6e6ff  4  light",
      "#00ff0080  1",
      "#ff0000ff  1",
    ]);
  });
});
