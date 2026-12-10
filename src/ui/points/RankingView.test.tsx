import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { RankingDto } from "@/lib/points/ranking";
import type { CharacterLook } from "@/lib/sprites/character";
import { RankingView, type RankingViewProps } from "./RankingView";

const look = {} as CharacterLook;
const item = (rank: number, displayName: string, points: number, isMe = false) => ({
  rank,
  displayName,
  character: look,
  points,
  isMe,
});
const dto = (over: Partial<RankingDto> = {}): RankingDto => ({
  which: "current",
  month: "2026-12",
  items: [item(1, "Ánh", 50), item(2, "Bình", 40, true), item(2, "Cường", 40)],
  own: { rank: 2, points: 40 },
  ...over,
});
const base: RankingViewProps = {
  gate: "on",
  which: "current",
  onWhich: () => {},
  status: "ready",
  data: dto(),
  errorCode: null,
  onRetry: () => {},
  atlas: null,
};
const render = (p: Partial<RankingViewProps> = {}) =>
  renderToStaticMarkup(<RankingView {...base} {...p} />);

describe("RankingView", () => {
  it("ready: labelled ordered list with rank, name and points; head is decorative", () => {
    const html = render();
    expect(html).toContain('<ol aria-labelledby="ranking-list-title"');
    expect(html).toContain("Ánh");
    expect(html).toContain("50 cookies");
    expect(html.match(/<img[^>]*src="\/sprites\/cookie\.png"[^>]*width="16"/g)).toHaveLength(
      dto().items.length,
    );
    expect(html).not.toContain("not browser cookies");
    expect(html).toContain("Dec 2026");
    expect(html).toContain('aria-hidden="true"');
    expect(html).toMatch(/<h1[^>]*>Monthly ranking<\/h1>/);
  });

  it("own row in the top 10 has (You) text and aria-current, and no separate line", () => {
    const html = render();
    expect(html).toContain("(You)");
    expect(html).toContain('aria-current="true"');
    expect(html).not.toContain("Your rank");
  });

  it("own outside the top 10 gets a line after the list", () => {
    const html = render({
      data: dto({ items: [item(1, "Ánh", 50)], own: { rank: 12, points: 40 } }),
    });
    expect(html).toContain("Your rank: 12 · 40 cookies");
    expect(html.match(/<img[^>]*cookie\.png/g)).toHaveLength(2);
    expect(html).not.toContain("(You)");
  });

  it("own rank null says Not ranked yet; own null shows no own line", () => {
    expect(
      render({ data: dto({ items: [item(1, "Ánh", 50)], own: { rank: null, points: 0 } }) }),
    ).toContain("Not ranked yet");
    const none = render({
      data: dto({ items: [item(1, "Ánh", 50)], own: null }),
    });
    expect(none).not.toContain("Not ranked yet");
    expect(none).not.toContain("Your rank");
  });

  it("toggle: two buttons in a labelled group, aria-pressed follows which", () => {
    const html = render({ which: "previous", data: dto({ which: "previous" }) });
    expect(html).toContain('role="group" aria-label="Month"');
    expect(html).toContain("This month");
    expect(html).toContain("Last month");
    expect(html.match(/type="button"/g)!.length).toBeGreaterThanOrEqual(2);
    expect(html).toMatch(/aria-pressed="false"[^>]*>This month/);
    expect(html).toMatch(/aria-pressed="true"[^>]*>Last month/);
  });

  it("empty list shows the empty copy", () => {
    expect(render({ data: dto({ items: [], own: { rank: null, points: 0 } }) })).toContain(
      "No one has earned cookies this month yet.",
    );
  });

  it("loading is aria-busy; a stale month counts as loading", () => {
    expect(render({ status: "loading", data: null })).toContain('aria-busy="true"');
    const stale = render({ which: "previous", data: dto() });
    expect(stale).not.toContain("<ol");
  });

  it("error shows an alert and a retry button", () => {
    const html = render({ status: "error", data: null, errorCode: "unavailable" });
    expect(html).toContain('role="alert"');
    expect(html).toContain("Try again");
  });

  it("gate off shows the off copy and no list", () => {
    const html = render({ gate: "off" });
    expect(html).toContain("Cookies are turned off");
    expect(html).not.toContain("<ol");
  });

  it("has the not-evaluated line", () => {
    expect(render()).toContain("never used to evaluate your work");
  });

  it("the name cell can shrink and truncate (390 px)", () => {
    expect(render()).toMatch(/class="min-w-0 flex-1 truncate/);
  });
});
