import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { SeatBubble } from "@/lib/chat/bubbles";
import type { PresenceStatus } from "@/lib/presence/status";
import { FollowTags, newFollowStore } from "./FollowTags";

const area = { w: 400, h: 300 };
const render = (
  seats: {
    id: string;
    name: string;
    bubble?: SeatBubble;
    status?: PresenceStatus;
    emote?: { emote: "wave"; seq: number };
    confetti?: { drawId: string };
  }[],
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

  it("the follow tag dot is the present green, not bg-current (BUG-033)", () => {
    const m = /data-marker="dot" class="([^"]*)" style="([^"]*)"/.exec(
      render([{ id: "a", name: "A" }]),
    );
    expect(m?.[1]).not.toContain("bg-current");
    expect(m?.[2]).toContain("background-color:#16a34a");
  });

  it("a bubble only for a follower with text; z-index below the open tags (no z-30)", () => {
    const html = render([
      { id: "a", name: "A", bubble: { text: "Xin chào", image: false } },
      { id: "b", name: "B" },
    ]);
    expect(html.match(/data-follow-bubble=/g)).toHaveLength(1);
    expect(html).toContain("Xin chào");
    expect(html).not.toContain("z-30");
  });

  it("an image follow bubble shows the pixel icon and Image, no <img>", () => {
    const html = render([{ id: "a", name: "A", bubble: { text: "", image: true } }]);
    expect(html).toContain("data-bubble-icon");
    expect(html).toContain("Image");
    expect(html).not.toContain("<img");
  });

  it("markup carries no transform and starts invisible (positions are written imperatively)", () => {
    const html = render([{ id: "a", name: "A", bubble: { text: "hi", image: false } }]);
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

  it("a follower with confetti renders data-follow-confetti; none without", () => {
    const html = render([
      { id: "a", name: "A", confetti: { drawId: "d1" } },
      { id: "b", name: "B" },
    ]);
    expect(html.match(/data-follow-confetti=/g)).toHaveLength(1);
    expect(html).toContain('data-follow-confetti="a"');
    expect(html).toContain('data-confetti="d1:a"');
  });

  it("a follower with a status renders data-follow-pill with icon + label; none without", () => {
    const html = render([
      { id: "a", name: "A", status: "need_help" },
      { id: "b", name: "B" },
    ]);
    expect(html.match(/data-follow-pill=/g)).toHaveLength(1);
    expect(html).toContain('data-status-icon="need_help"');
    expect(html).toContain(">need help</span>");
    expect(html).toContain("-translate-y-full");
    expect(html).not.toContain("transform:");
  });
});

describe("FollowTags for a chair sitter (GAM-16)", () => {
  const tag = { x: 0, y: 0, w: 60, h: 16 };
  const chair = (pill: { x: number; y: number; w: number; h: number } | null) => ({
    id: "a",
    name: "Nguyễn Thị Ánh",
    status: "busy" as const,
    bubble: { text: "Xin chào", image: false },
    chair: { tag, pill },
  });
  const seat = (pill: Parameters<typeof chair>[0]) =>
    renderToStaticMarkup(<FollowTags seats={[chair(pill)]} store={newFollowStore()} area={area} />);

  it("has no second name and no tag to flash here, but keeps the pill and the bubble", () => {
    const html = seat({ x: 0, y: 0, w: 60, h: 18 });
    expect(html).not.toContain("data-follow-tag");
    expect(html).not.toContain("Nguyễn Thị Ánh");
    expect(html).toContain('<span hidden=""></span>');
    expect(html).toContain("data-follow-pill");
    expect(html).toContain("Xin chào");
  });

  it("draws the pill as its icon only, or not at all, as the chair's slot says", () => {
    expect(seat({ x: 0, y: 0, w: 28, h: 18 })).toContain('data-compact=""');
    expect(seat({ x: 0, y: 0, w: 60, h: 18 })).not.toContain("data-compact");
    expect(seat(null)).not.toContain("data-follow-pill");
  });
});
