import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { fromAvatarLook } from "@/lib/sprites/character";
import { avatarFor } from "@/lib/sprites/avatar";
import { portalCopy } from "../copy/portal";
import { LookGrid, type LookGridProps } from "./LookGrid";
import { PREVIEW_DIRS, PREVIEW_POSES } from "./pixel-look-preview";
import { emptyAtlas, realAtlas } from "./test-look";

const copy = portalCopy.profile.character;
const character = { ...fromAvatarLook({ ...avatarFor("g"), style: 1 }), pants: null };
const render = (p: Partial<LookGridProps> = {}) =>
  renderToStaticMarkup(
    <LookGrid
      atlas={realAtlas}
      character={character}
      selected={{ dir: "s", anim: "sit" }}
      onSelect={() => {}}
      {...p}
    />,
  );
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;

describe("LookGrid", () => {
  it("12 labelled cells (3 directions x 4 poses), one per (dir, pose), column and row headers visible", () => {
    const html = render();
    expect(count(html, /<button/g)).toBe(12);
    for (const dir of PREVIEW_DIRS) {
      expect(html).toContain(`>${copy.dirs[dir]}</span>`);
      for (const { anim } of PREVIEW_POSES) {
        expect(html).toContain(`aria-label="${copy.cell(copy.dirs[dir], copy.poses[anim])}"`);
      }
    }
    for (const { anim } of PREVIEW_POSES) expect(html).toContain(`>${copy.poses[anim]}</span>`);
    expect(html).toContain(`aria-label="${copy.gridLabel}"`);
    expect(count(html, /<canvas/g)).toBe(12);
  });

  it('selected cell has aria-pressed="true", the others "false"', () => {
    const html = render({ selected: { dir: "e", anim: "type" } });
    expect(count(html, /aria-pressed="true"/g)).toBe(1);
    expect(count(html, /aria-pressed="false"/g)).toBe(11);
    const on = html.match(/<button[^>]*aria-pressed="true"[^>]*>/)![0];
    expect(on).toContain(`aria-label="${copy.cell(copy.dirs.e, copy.poses.type)}"`);
  });

  it("null atlas -> 12 placeholders and aria-busy", () => {
    const html = render({ atlas: null });
    expect(html).toContain('aria-busy="true"');
    expect(count(html, /<canvas/g)).toBe(0);
    expect(count(html, /<button/g)).toBe(12);
    expect(count(html, /inline-block rounded bg-divider/g)).toBe(12);
  });

  it('a cell without art shows the "no preview" text, not an empty box', () => {
    const html = render({ atlas: emptyAtlas });
    expect(count(html, new RegExp(copy.cellUnavailable, "g"))).toBe(12);
    expect(html).not.toContain("<canvas");
  });
});
