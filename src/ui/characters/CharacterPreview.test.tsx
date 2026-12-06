import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { SpriteManifest } from "@/lib/sprites/types";
import { charactersCopy } from "../copy/characters";
import type { Atlas } from "../roomlayout/loadAtlas";
import { CharacterPreview, type CharacterPreviewProps } from "./CharacterPreview";

const copy = charactersCopy.preview;
const atlas = {
  manifest: { tile: 32, frames: {}, layers: [] } as SpriteManifest,
  image: {} as HTMLImageElement,
} as Atlas;
const sample = {
  box: {
    width: 10,
    height: 20,
    ops: [
      {
        key: "avatar.body.sit.s",
        slot: "body" as const,
        tint: "#112233",
        x: 0,
        y: 0,
        w: 10,
        h: 20,
      },
    ],
  },
  pantsDrawn: true,
};
const parts = [
  { name: "Skin 2", mark: null },
  { name: "Hair 1", mark: "hidden" as const },
  { name: "Pants 1", mark: "draft" as const },
];
const render = (p: Partial<CharacterPreviewProps> = {}) =>
  renderToStaticMarkup(
    <CharacterPreview
      atlas={atlas}
      atlasFailed={false}
      sample={sample}
      parts={parts}
      view="front"
      onViewChange={() => {}}
      {...p}
    />,
  );
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;

describe("CharacterPreview", () => {
  it('sheet "loading" shows aria-busy and no canvas', () => {
    const html = render({ sheet: "loading", sample: null });
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain(copy.sheetLoading);
    expect(html).not.toContain("<canvas");
  });

  it('sheet "failed" shows the failed caption and no canvas', () => {
    const html = render({ sheet: "failed", sample: null });
    expect(html).toContain(copy.sheetFailed);
    expect(html).not.toContain("<canvas");
  });

  it("sheet null draws as before with a merged atlas", () => {
    expect(render({ sheet: null })).toBe(render());
    expect(count(render({ sheet: null }), /<canvas/g)).toBe(3);
  });

  it("atlas null: aria-busy placeholders, no canvas", () => {
    const html = render({ atlas: null, sample: null });
    expect(html).not.toContain("<canvas");
    expect(html).toContain('aria-busy="true"');
  });

  it("atlasFailed: the unavailable text and no canvas", () => {
    const html = render({ atlasFailed: true, atlas: null });
    expect(html).toContain(copy.unavailable);
    expect(html).not.toContain("<canvas");
  });

  it("ready: three canvases with front labels; the caption lists the parts with marks", () => {
    const html = render();
    expect(count(html, /<canvas/g)).toBe(3);
    for (const scale of [1, 2, 4]) {
      expect(html).toContain(`aria-label="${copy.label(copy.views.front, scale)}"`);
    }
    expect(html).toContain("Skin 2 · Hair 1 (hidden) · Pants 1 (draft)");
    expect(html).toContain(copy.caption);
    expect(html).not.toContain(copy.pantsNote);
  });

  it("back view: labels say Back", () => {
    const html = render({ view: "back" });
    expect(html).toContain(`aria-label="${copy.label(copy.views.back, 4)}"`);
    expect(html).not.toContain(copy.label(copy.views.front, 1));
  });

  it("shows the pants note when the pants layer is not drawn", () => {
    expect(render({ sample: { ...sample, pantsDrawn: false } })).toContain(copy.pantsNote);
  });
});
