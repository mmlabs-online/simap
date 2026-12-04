import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { avatarFor } from "@/lib/sprites/avatar";
import { fromAvatarLook } from "@/lib/sprites/character";
import { portalCopy } from "../copy/portal";
import { LookStage, type LookStageProps } from "./LookStage";
import { realAtlas } from "./test-look";

const copy = portalCopy.profile.character;
const character = { ...fromAvatarLook({ ...avatarFor("g"), style: 1 }), pants: null };

const render = (p: Partial<LookStageProps> = {}) =>
  renderToStaticMarkup(
    <LookStage
      atlas={realAtlas}
      atlasFailed={false}
      character={character}
      pose={{ dir: "s", anim: "sit" }}
      onPoseChange={() => {}}
      {...p}
    />,
  );
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;

describe("LookStage", () => {
  it("large 4x and 1x canvases labelled with the selected cell; the grid is rendered", () => {
    const html = render({ pose: { dir: "n", anim: "walk" } });
    const label = copy.cell(copy.dirs.n, copy.poses.walk);
    for (const scale of [1, 4]) {
      expect(html).toContain(`aria-label="${copy.previewLabel(label, scale)}"`);
    }
    expect(count(html, /role="img"/g)).toBe(2);
    expect(count(html, /<canvas/g)).toBe(2 + 12);
    expect(html).toContain(`aria-label="${copy.gridLabel}"`);
    expect(html).toContain(copy.stageLabel);
    expect(html).toContain(copy.mapsCaption);
  });

  it("atlasFailed shows previewUnavailable and no canvases", () => {
    const html = render({ atlas: null, atlasFailed: true });
    expect(html).not.toContain("<canvas");
    expect(html).toContain(copy.previewUnavailable);
    expect(html).not.toContain(copy.gridLabel);
  });

  it("atlas null (loading): aria-busy placeholders, no canvas", () => {
    const html = render({ atlas: null });
    expect(html).not.toContain("<canvas");
    expect(html).toContain('aria-busy="true"');
  });

  it("tokens: stage on the sprite tile with a divider border, no legacy classes", () => {
    const html = render();
    expect(html).toMatch(/<div class="[^"]*bg-tile[^"]*"/);
    expect(html).toContain("border-divider");
    expect(html).not.toContain("surface-container");
    expect(html).not.toContain("outline-variant");
  });
});
