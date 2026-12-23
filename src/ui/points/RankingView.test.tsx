import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  EVENT_RANKING_BOARDS,
  RANKING_BOARDS,
  type AnyRankingBoard,
  type EventRankingBoard,
  type RankingBoard,
  type RankingDto,
} from "@/lib/points/ranking";
import type { CharacterLook } from "@/lib/sprites/character";
import { RankingView, type RankingBoardState, type RankingViewProps } from "./RankingView";

const look = {} as CharacterLook;
const item = (rank: number, displayName: string, points: number, isMe = false) => ({
  rank,
  memberId: `m-${displayName}`,
  displayName,
  hasPhoto: false,
  photoVersion: 0,
  character: look,
  points,
  isMe,
});
const dto = (board: AnyRankingBoard, over: Partial<RankingDto> = {}): RankingDto => ({
  board,
  weekStart: board === "earners" || board === "spenders" ? "2026-12-14" : null,
  items: [item(1, "Ánh", 50), item(2, "Bình", 40, true), item(2, "Cường", 40)],
  own: { rank: 2, points: 40 },
  ...over,
});
const ready = (board: AnyRankingBoard, over: Partial<RankingDto> = {}): RankingBoardState => ({
  status: "ready",
  data: dto(board, over),
  errorCode: null,
  onRetry: () => {},
});
const boardsOf = (
  f: (b: RankingBoard) => RankingBoardState = (b) => ready(b),
): RankingViewProps["boards"] => ({
  richest: f("richest"),
  earners: f("earners"),
  spenders: f("spenders"),
});
const base: RankingViewProps = { gate: "on", boards: boardsOf(), atlas: null };
const render = (p: Partial<RankingViewProps> = {}) =>
  renderToStaticMarkup(<RankingView {...base} {...p} />);

describe("RankingView", () => {
  it("ready: three labelled boards in order richest, earners, spenders with rank, head, name, cookies", () => {
    const html = render();
    const titles = [...html.matchAll(/<h2 id="ranking-(\w+)-title"/g)].map((m) => m[1]);
    expect(titles).toEqual([...RANKING_BOARDS]);
    for (const b of RANKING_BOARDS) {
      expect(html).toContain(`<ol aria-labelledby="ranking-${b}-title"`);
    }
    expect(html).toContain('<span lang="vi">Top đại gia</span>');
    expect(html).toContain('<span lang="vi">Top Hoa Hậu</span>');
    expect(html).toContain('<span lang="vi">Kẻ hủy diệt cookie</span>');
    expect(html).toContain("Richest: most cookies right now");
    expect(html).toContain("Top earners: most cookies received from colleagues this week");
    expect(html).toContain("refunds deducted");
    expect(html).toContain("Ánh");
    expect(html).toContain("50 cookies");
    expect(html.match(/<img[^>]*src="\/sprites\/cookie\.png"[^>]*width="16"/g)).toHaveLength(
      3 * dto("richest").items.length,
    );
    expect(html).toContain('aria-hidden="true"');
    expect(html).toMatch(/<h1[^>]*>Cookie ranking<\/h1>/);
    expect(html).toContain("grid grid-cols-1 gap-4 lg:grid-cols-3");
  });

  it("no month toggle and no month label", () => {
    const html = render();
    expect(html).not.toContain('role="group"');
    expect(html).not.toContain("Last month");
    expect(html).not.toContain("This month");
    expect(html).not.toContain("Monthly");
    expect(html).not.toContain("<button");
  });

  it("weekly boards show the week line; richest does not", () => {
    const only = (b: RankingBoard) =>
      render({
        boards: boardsOf((x) =>
          x === b ? ready(x) : { ...ready(x), data: null, status: "loading" },
        ),
      });
    expect(only("earners")).toContain("Mon Dec 14 – Sun Dec 20 (UTC+7)");
    expect(only("spenders")).toContain("Mon Dec 14 – Sun Dec 20 (UTC+7)");
    expect(only("richest")).not.toContain("Dec 14");
  });

  it("own in the top has (You) and aria-current and no separate line", () => {
    const html = render();
    expect(html.match(/\(You\)/g)).toHaveLength(3);
    expect(html.match(/aria-current="true"/g)).toHaveLength(3);
    expect(html).not.toContain("Your rank");
  });

  it("own outside the top 10 gets a line after the list, on every board", () => {
    const html = render({
      boards: boardsOf((b) =>
        ready(b, { items: [item(1, "Ánh", 50)], own: { rank: 12, points: 40 } }),
      ),
    });
    expect(html.match(/Your rank: 12 · 40 cookies/g)).toHaveLength(3);
    expect(html).not.toContain("(You)");
  });

  it("own rank null says Not ranked yet; own null shows no own line", () => {
    const notRanked = render({
      boards: boardsOf((b) =>
        ready(b, { items: [item(1, "Ánh", 50)], own: { rank: null, points: 0 } }),
      ),
    });
    expect(notRanked.match(/Not ranked yet/g)).toHaveLength(3);
    const none = render({
      boards: boardsOf((b) => ready(b, { items: [item(1, "Ánh", 50)], own: null })),
    });
    expect(none).not.toContain("Not ranked yet");
    expect(none).not.toContain("Your rank");
  });

  it("each board has its own empty copy", () => {
    const html = render({ boards: boardsOf((b) => ready(b, { items: [], own: null })) });
    expect(html).toContain("No one has cookies yet.");
    expect(html).toContain("No one has received cookies from colleagues this week yet.");
    expect(html).toContain("No one has spent cookies this week yet.");
    expect(html).not.toContain("<ol");
  });

  it("one board error shows an alert and retry while the others render", () => {
    const html = render({
      boards: boardsOf((b) =>
        b === "spenders"
          ? { status: "error", data: null, errorCode: "unavailable", onRetry: () => {} }
          : ready(b),
      ),
    });
    expect(html.match(/role="alert"/g)).toHaveLength(1);
    expect(html).toContain("Try again");
    expect(html.match(/<ol/g)).toHaveLength(2);
  });

  it("a loading board is aria-busy and shows no list; an unknown gate loads all boards", () => {
    const one = render({
      boards: boardsOf((b) =>
        b === "earners"
          ? { status: "loading", data: null, errorCode: null, onRetry: () => {} }
          : ready(b),
      ),
    });
    expect(one.match(/aria-busy="true"/g)).toHaveLength(1);
    expect(one.match(/<ol/g)).toHaveLength(2);
    const unknown = render({ gate: "unknown" });
    expect(unknown.match(/aria-busy="true"/g)).toHaveLength(3);
    expect(unknown).not.toContain("<ol");
  });

  it("a body for another board is not shown", () => {
    const html = render({
      boards: boardsOf((b) => (b === "earners" ? ready("spenders") : ready(b))),
    });
    expect(html.match(/<ol/g)).toHaveLength(2);
  });

  it("gate off shows the off copy and no list", () => {
    const html = render({ gate: "off" });
    expect(html).toContain("Cookies are turned off");
    expect(html).not.toContain("<ol");
  });

  it("has no not-evaluated line (Ming, 2026-12-18)", () => {
    expect(render()).not.toContain("never used to evaluate your work");
  });

  it("the name cell can shrink and truncate (390 px)", () => {
    const html = render({
      boards: boardsOf((b) =>
        ready(b, {
          items: [item(1, "Ánh", 50), item(2, "Bình", 40), item(3, "Chi", 30), item(4, "Dũng", 20)],
        }),
      ),
    });
    expect(html).toMatch(/class="min-w-0 flex-1 truncate/);
    expect(html).toMatch(/class="w-full truncate text-center/);
  });

  describe("podium", () => {
    const four = () =>
      render({
        boards: boardsOf((b) =>
          b === "richest"
            ? ready(b, {
                items: [
                  item(1, "Ánh", 50),
                  item(2, "Bình", 40),
                  item(3, "Chi", 30),
                  item(4, "Dũng", 20),
                ],
              })
            : { status: "loading", data: null, errorCode: null, onRetry: () => {} },
        ),
      });
    it("keeps rank order in the DOM and places 2nd, 1st, 3rd by grid column", () => {
      const html = four();
      const names = [...html.matchAll(/(Ánh|Bình|Chi|Dũng)/g)].map((m) => m[1]);
      expect(names).toEqual(["Ánh", "Bình", "Chi", "Dũng"]);
      const cols = [...html.matchAll(/<li[^>]*class="(col-start-\d) row-start-1/g)].map(
        (m) => m[1],
      );
      expect(cols).toEqual(["col-start-2", "col-start-1", "col-start-3"]);
    });
    it("each podium place has a crown, its ordinal and a screen-reader rank; rank 4 on is a row", () => {
      const html = four();
      expect(html.match(/<svg aria-hidden="true" viewBox="0 0 24 24"/g)).toHaveLength(3);
      for (const [n, suf] of [
        [1, "st"],
        [2, "nd"],
        [3, "rd"],
      ] as const) {
        expect(html).toContain(
          `<span class="text-title">${n}</span><span class="text-caption uppercase">${suf}</span>`,
        );
      }
      expect(html.match(/<span class="sr-only">Rank \d<\/span>/g)).toHaveLength(4);
      expect(html).toMatch(/<li class="col-span-3 [^"]*">/);
    });
    it("tied ranks share the medal colour", () => {
      const html = render(); // ranks 1, 2, 2
      expect(html.match(/bg-info-tint text-info/g)).toHaveLength(2 * 3);
    });
  });
});

describe("RankingView avatar (D227)", () => {
  it("shows the profile photo when there is one (56 px for 1st, 48 px for 2nd and 3rd, 32 px on rows)", () => {
    const html = render({
      boards: boardsOf((b) =>
        ready(b, {
          items: [item(1, "Ánh", 50), item(2, "Bình", 40), item(3, "Chi", 30), item(4, "Dũng", 20)],
        }),
      ),
      photoUrl: (id) => `blob:${id}`,
    });
    expect(html).toMatch(/<img src="blob:m-Ánh"[^>]*width="56"/);
    expect(html).toMatch(/<img src="blob:m-Bình"[^>]*width="48"/);
    expect(html).toMatch(/<img src="blob:m-Dũng"[^>]*width="32"/);
  });
  it("keeps the pixel head without a photo", () => {
    expect(render({ photoUrl: () => null })).not.toContain('<img src="blob:');
    expect(render()).not.toContain('<img src="blob:');
  });
});

describe("RankingView event boards (D241)", () => {
  const eventBoards = (f: (b: EventRankingBoard) => RankingBoardState = (b) => ready(b)) => ({
    eventRichest: f("eventRichest"),
    eventEarners: f("eventEarners"),
  });

  it("shows exactly the two event boards in order with Event subtitles, two columns and no week line", () => {
    const html = render({ boards: eventBoards() });
    const titles = [...html.matchAll(/<h2 id="ranking-(\w+)-title"/g)].map((m) => m[1]);
    expect(titles).toEqual([...EVENT_RANKING_BOARDS]);
    expect(html).toContain('<span lang="vi">Top đại gia</span>');
    expect(html).toContain('<span lang="vi">Top Hoa Hậu</span>');
    expect(html).not.toContain("Kẻ hủy diệt cookie");
    expect(html).toContain(
      "Event: most cookies earned since Thu Dec 24, 00:00 (UTC+7), spending not deducted",
    );
    expect(html).toContain(
      "Event: most cookies received from colleagues since Thu Dec 24, 00:00 (UTC+7)",
    );
    expect(html).not.toContain("Mon Dec 14");
    expect(html).toContain("grid grid-cols-1 gap-4 lg:grid-cols-2");
  });

  it("own rank outside the top 10 and its own empty copy", () => {
    const outside = render({
      boards: eventBoards((b) =>
        ready(b, { items: [item(1, "Ánh", 50)], own: { rank: 12, points: 40 } }),
      ),
    });
    expect(outside.match(/Your rank: 12 · 40 cookies/g)).toHaveLength(2);
    const empty = render({ boards: eventBoards((b) => ready(b, { items: [], own: null })) });
    expect(empty).toContain("No one has earned cookies since Thu Dec 24 yet.");
    expect(empty).toContain("No one has received cookies from colleagues since Thu Dec 24 yet.");
  });

  it("unknown mode: heading and busy state, no board", () => {
    const html = render({ boards: null });
    expect(html).toMatch(/<h1[^>]*>Cookie ranking<\/h1>/);
    expect(html).toContain('aria-busy="true"');
    expect(html).not.toContain("<h2");
  });

  it("mode error: one alert and Retry, no board; the off gate still wins", () => {
    const modeError = { errorCode: "unavailable", onRetry: () => {} };
    const html = render({ boards: null, modeError });
    expect(html.match(/role="alert"/g)).toHaveLength(1);
    expect(html).toContain("Try again");
    expect(html).not.toContain("<h2");
    const off = render({ gate: "off", boards: null, modeError });
    expect(off).toContain("Cookies are turned off");
    expect(off).not.toContain('role="alert"');
  });
});
