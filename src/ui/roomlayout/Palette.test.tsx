import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PaletteEntry } from "@/lib/layout-editor/palette";
import type { LayoutItem } from "@/lib/sprites/layout";
import type { CatalogImages } from "./catalog-images";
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

const noArt = { sprite: null, hasImage: false, imageVersion: 0 };
const withImage = { sprite: null, hasImage: true, imageVersion: 1 };
const catalogRow = (builtinKey: string, s = withImage): LayoutItem => ({
  builtinKey,
  name: builtinKey,
  group: "g",
  w: 1,
  h: 1,
  kind: "fixture",
  directional: false,
  fixedSize: false,
  art: { n: noArt, e: noArt, s, w: noArt },
});
const images = { source: () => ({}) as CanvasImageSource } as unknown as CatalogImages;
const doorRow = (html: string) => html.slice(html.indexOf("<button"), html.indexOf("</button>"));

describe("Palette fixture row preview", () => {
  const doorGroups = [{ group: "Doors", entries: [e("Door", "door")] }];

  it("fixture row with a catalog row renders an ItemSwatch preview", () => {
    const row = doorRow(
      render({
        groups: doorGroups,
        previewItems: [catalogRow("door")],
        catalogImages: images,
      }),
    );
    expect(row).toContain("<canvas");
    expect(row.indexOf("<canvas")).toBeLessThan(row.indexOf("Door"));
  });

  it("fixture row without art renders the empty slot", () => {
    const missing = doorRow(render({ groups: doorGroups, previewItems: [] }));
    expect(missing).toContain("size-6");
    expect(missing).not.toContain("<canvas");
    expect(missing).toContain("Door");
    const noImage = doorRow(
      render({
        groups: doorGroups,
        previewItems: [catalogRow("door", noArt)],
        catalogImages: images,
      }),
    );
    expect(noImage).not.toContain("<canvas");
    expect(noImage).toContain("Door");
  });

  it("seat rows keep their SeatPreview", () => {
    const seat: PaletteEntry = {
      ...e("Standard", "seat:1"),
      kind: "seat",
      set: { setId: "1", deskKey: "desk", chairKey: null, mode: "seat" },
    } as unknown as PaletteEntry;
    const row = doorRow(
      render({
        groups: [{ group: "Seats", entries: [seat] }],
        previewItems: [catalogRow("desk")],
        catalogImages: images,
      }),
    );
    expect(row.match(/<canvas/g)).toHaveLength(1);
  });
});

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
