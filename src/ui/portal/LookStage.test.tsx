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
  it("labelled canvases for the selected cell; Pose and Facing controls instead of the grid", () => {
    const html = render({ pose: { dir: "n", anim: "walk" } });
    const label = copy.cell(copy.dirs.n, copy.poses.walk);
    for (const scale of [1, 2, 4]) {
      expect(html).toContain(`aria-label="${copy.previewLabel(label, scale)}"`);
    }
    expect(count(html, /role="img"/g)).toBe(3);
    expect(count(html, /<canvas/g)).toBe(3);
    expect(html).toContain(`>${copy.poseLegend}<`);
    expect(html).toContain(`>${copy.facingLegend}<`);
    expect(html).not.toContain("Poses and directions");
    expect(html).toContain(copy.stageLabel);
    expect(html).toContain(copy.mapsCaption);
  });

  it("with a pet the preview label names the pet; without a pet or a missing frame the label is unchanged", () => {
    const label = copy.cell(copy.dirs.s, copy.poses.sit);
    const withPet = render({ pet: { key: "pet.cat_orange", name: "Cat" } });
    expect(withPet).toContain(`aria-label="${copy.previewWithPet(label, 4, "Cat")}"`);
    for (const html of [render(), render({ pet: { key: "pet.nope", name: "Cat" } })]) {
      expect(html).toContain(`aria-label="${copy.previewLabel(label, 4)}"`);
    }
  });

  it("atlasFailed shows previewUnavailable and no canvases", () => {
    const html = render({ atlas: null, atlasFailed: true });
    expect(html).not.toContain("<canvas");
    expect(html).toContain(copy.previewUnavailable);
    expect(html).not.toContain(copy.poseLegend);
  });

  it("atlas null (loading): aria-busy placeholders, no canvas", () => {
    const html = render({ atlas: null });
    expect(html).not.toContain("<canvas");
    expect(html).toContain('aria-busy="true"');
  });

  it("the 1x preview and the maps caption sit outside the sticky block", () => {
    const html = render();
    const outside = html.lastIndexOf('<div class="hidden items-center');
    expect(outside).toBeGreaterThan(0);
    const sticky = html.slice(0, outside);
    const label1 = copy.previewLabel(copy.cell(copy.dirs.s, copy.poses.sit), 1);
    expect(sticky).not.toContain(copy.mapsCaption);
    expect(sticky).not.toContain(`aria-label="${label1}"`);
    expect(html.slice(outside)).toContain(`aria-label="${label1}"`);
    expect(html.slice(outside)).toContain(copy.mapsCaption);
  });

  it("stage is sticky top-0 with an opaque background", () => {
    const root = /<div class="([^"]*)"/.exec(render())![1];
    for (const c of ["sticky", "top-0", "bg-tile", "z-10"]) expect(root).toContain(c);
  });

  it("tokens: stage on the sprite tile with a divider border, no legacy classes", () => {
    const html = render();
    expect(html).toMatch(/<div class="[^"]*bg-tile[^"]*"/);
    expect(html).toContain("border-divider");
    expect(html).not.toContain("surface-container");
    expect(html).not.toContain("outline-variant");
  });
});
