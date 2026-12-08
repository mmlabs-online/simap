import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FollowTags, newFollowStore } from "./FollowTags";

const area = { w: 400, h: 300 };
const render = (
  seats: { id: string; name: string; bubble?: string; emote?: { emote: "wave"; seq: number } }[],
) => renderToStaticMarkup(<FollowTags seats={seats} store={newFollowStore()} area={area} />);

describe("FollowTags", () => {
  it("one aria-hidden pointer-events-none tag per follower with the name (Vietnamese diacritics intact)", () => {
    const html = render([
      { id: "a", name: "Nguyễn Thị Ánh" },
      { id: "b", name: "Lee" },
    ]);
    const tags = [...html.matchAll(/<span aria-hidden="true" data-follow-tag="[^"]*"[^>]*>/g)];
    expect(tags).toHaveLength(2);
    for (const t of tags) expect(t[0]).toContain("pointer-events-none");
    expect(html).toContain("Nguyễn Thị Ánh");
    expect(html).not.toContain("<button");
  });

  it("a bubble only for a follower with text; z-index below the open tags (no z-30)", () => {
    const html = render([
      { id: "a", name: "A", bubble: "Xin chào" },
      { id: "b", name: "B" },
    ]);
    expect(html.match(/data-follow-bubble=/g)).toHaveLength(1);
    expect(html).toContain("Xin chào");
    expect(html).not.toContain("z-30");
  });

  it("markup carries no transform and starts invisible (positions are written imperatively)", () => {
    const html = render([{ id: "a", name: "A", bubble: "hi" }]);
    expect(html).not.toContain("transform:");
    expect(html).not.toContain("translate3d");
    expect(html.match(/ invisible /g)).toHaveLength(2);
  });

  it("renders the emote element for a follower with an emote, below the tag z-index", () => {
    const html = render([
      { id: "a", name: "A", emote: { emote: "wave", seq: 3 } },
      { id: "b", name: "B" },
    ]);
    expect(html.match(/data-follow-emote=/g)).toHaveLength(1);
    expect(html).toContain('aria-label="A: Wave"');
    expect(html).toMatch(/data-follow-emote="a"[^>]*z-\[5\]|z-\[5\][^>]*data-follow-emote/);
  });
});
