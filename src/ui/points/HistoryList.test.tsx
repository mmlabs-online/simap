import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PointsHistoryItem } from "@/lib/points/history";
import { HistoryList, type HistoryListProps } from "./HistoryList";

const noop = () => {};
const item = (o: Partial<PointsHistoryItem> = {}): PointsHistoryItem => ({
  id: "1",
  amount: 20,
  source: "grant",
  reason: "Great work",
  date: "2026-12-09",
  createdAt: "2026-12-09T03:04:05.000Z",
  actor: { displayName: "Lan" },
  reverses: null,
  reversed: false,
  earnMonth: "2026-12",
  ...o,
});
const base: HistoryListProps = {
  items: [item()],
  status: "ready",
  errorCode: null,
  hasMore: false,
  loadingMore: false,
  onLoadMore: noop,
  onRetry: noop,
  emptyText: "Nothing yet",
  liveText: "",
};
const render = (p: Partial<HistoryListProps> = {}) =>
  renderToStaticMarkup(<HistoryList {...base} {...p} />);

describe("HistoryList", () => {
  it("renders rows in the given order with date, amount, source, reason and granter", () => {
    const html = render({
      items: [item({ id: "a", reason: "First" }), item({ id: "b", amount: -15, reason: "Second" })],
    });
    expect(html.indexOf("First")).toBeLessThan(html.indexOf("Second"));
    expect(html).toContain('<time dateTime="2026-12-09">9 Dec 2026</time>');
    expect(html).toContain("+20 cookies");
    expect(html).toContain("−15 cookies");
    expect(html).toContain("plus 20 cookies");
    expect(html).not.toContain("cookie.png");
    expect(html).toContain("Grant");
    expect(html).toContain("From Lan");
    expect(html.match(/<li/g)).toHaveLength(2);
  });

  it("music rows show their label and the track title, no granter line and no Reverse", () => {
    for (const [source, label, amount] of [
      ["music_refund", "Track refund", 1],
      ["music_skip", "Skipped a track", -2],
    ] as const) {
      const html = render({
        items: [item({ source, amount, reason: "Bài ca không quên", actor: null })],
      });
      expect(html).toContain(label);
      expect(html).toContain("Bài ca không quên");
      expect(html).not.toContain("From");
      expect(html).not.toContain(">Reverse<");
    }
  });

  it("an early check-in row shows its date only, never a time", () => {
    const html = render({
      items: [item({ source: "checkin_early", createdAt: null, reason: null, actor: null })],
    });
    expect(html).toContain("9 Dec 2026");
    expect(html).not.toContain("03:04");
    expect(html).not.toContain("From");
  });

  it("a first check-in row shows its date only, never a time", () => {
    const html = render({
      items: [item({ source: "checkin", createdAt: null, reason: null, actor: null })],
    });
    expect(html).toContain("9 Dec 2026");
    expect(html).toContain("First check-in");
    expect(html).not.toContain("03:04");
    expect(html).not.toContain("From");
  });

  it("marks reversed and reversal rows", () => {
    const html = render({
      items: [
        item({ id: "a", reversed: true }),
        item({ id: "b", source: "reversal", amount: -20, reverses: "a" }),
      ],
    });
    expect(html).toContain("Reversed");
    expect(html).toContain("Reverses an earlier entry");
  });

  it("Load more only when hasMore, disabled while loading more", () => {
    expect(render()).not.toContain("Load more");
    expect(render({ hasMore: true })).toContain("Load more");
    expect(render({ hasMore: true, loadingMore: true })).toMatch(/<button[^>]*disabled/);
  });

  it("Reverse only with onReverse and a reversible row", () => {
    expect(render()).not.toContain("Reverse");
    const html = render({
      onReverse: noop,
      items: [item({ id: "a" }), item({ id: "b", source: "purchase", amount: -5 })],
    });
    expect(html.match(/>Reverse</g)).toHaveLength(1);
    expect(html).toContain('aria-label="Reverse 20 cookies, Grant, 9 Dec 2026"');
  });

  it("shows the empty text and the live status", () => {
    const html = render({ items: [], liveText: "Showing 0 entries" });
    expect(html).toContain("Nothing yet");
    expect(html).toContain('role="status"');
    expect(html).toContain("Showing 0 entries");
  });

  it("an error shows an alert and Try again", () => {
    const html = render({ status: "error", errorCode: "unavailable" });
    expect(html).toContain('role="alert"');
    expect(html).toContain("Try again");
  });

  it("a failed Load more keeps the rows, shows an alert and keeps Load more", () => {
    const html = render({ hasMore: true, moreErrorCode: "internal" });
    expect(html).toContain("Great work");
    expect(html).toContain('role="alert"');
    expect(html).toContain("Load more");
  });
});

describe("HistoryList kudos row", () => {
  it("shows Cookie from Lan and the reason, with no separate From Lan line", () => {
    const html = render({ items: [item({ source: "kudos", reason: "Covered my shift" })] });
    expect(html).toContain("Cookie from Lan");
    expect(html).toContain("Covered my shift");
    expect(html).not.toContain("From Lan");
  });
});

describe("HistoryList gift row", () => {
  it("shows the label, the amount and the message", () => {
    const html = render({
      items: [
        item({
          source: "gift_received",
          amount: 20,
          reason: "For the coffee",
          actor: null,
          gift: { member: { id: "m", displayName: "Lan" } },
        }),
      ],
    });
    expect(html).toContain("Gift from Lan");
    expect(html).toContain("20");
    expect(html).toContain("For the coffee");
  });
});

describe("HistoryList variant", () => {
  it("grant granter: Admin view shows the real granter, member view shows the system", () => {
    const items = [item()];
    expect(render({ items, variant: "admin" })).toContain("From Lan");
    expect(render({ items, variant: "admin" })).not.toContain("From the system");
    expect(render({ items, variant: "member" })).toContain("From the system");
    expect(render({ items, variant: "member" })).not.toContain("From Lan");
  });

  it("member variant shows a 1x icon per amount, inside the aria-hidden amount span; default (Admin) shows none", () => {
    const items = [item({ id: "a" }), item({ id: "b", amount: -15 })];
    const html = render({ items, variant: "member" });
    expect(html.match(/<img[^>]*src="\/sprites\/cookie\.png"[^>]*width="16"/g)).toHaveLength(2);
    expect(html).toMatch(
      /<span aria-hidden="true"[^>]*><img[^>]*cookie\.png[^>]*\/>\+20 cookies<\/span>/,
    );
    expect(html).toContain("plus 20 cookies");
    expect(render({ items })).not.toContain("cookie.png");
  });
});

describe("HistoryList pet battle rows (GAM-12)", () => {
  it("with onReverse, battle stake, payout and refund rows have the label and no Reverse button", () => {
    const battle = { opponent: { id: "m", displayName: "Lan" } };
    const row = { reason: null, actor: null, battle };
    const html = render({
      onReverse: noop,
      items: [
        item({ ...row, id: "s", source: "battle_stake", amount: -10 }),
        item({ ...row, id: "p", source: "battle_payout", amount: 20 }),
        item({ ...row, id: "r", source: "battle_refund", amount: 10 }),
      ],
    });
    for (const label of ["Pet battle stake", "Pet battle won", "Pet battle returned"]) {
      expect(html).toContain(`${label} · vs Lan`);
    }
    expect(html).not.toContain(">Reverse<");
  });

  it("xì dách rows name the other side for the member and the Admin, without Reverse", () => {
    const items = [
      item({
        source: "xidach_return",
        reason: null,
        actor: null,
        xidach: { role: "player", others: [{ displayName: "Đặng Thị Huệ", amount: 10 }] },
      }),
    ];
    for (const html of [render({ items, onReverse: noop }), render({ items, variant: "member" })]) {
      expect(html).toContain("Xì dách returned · won 10 from Đặng Thị Huệ");
      expect(html).not.toContain(">Reverse<");
    }
  });

  it("tug-of-war rows name the opponent for the member and the Admin, without Reverse", () => {
    const row = { reason: null, actor: null, tug: { opponent: "buffalo" as const } };
    const items = [
      item({ ...row, id: "w", source: "tug_reward", amount: 100 }),
      item({ ...row, id: "p", source: "tug_play", amount: -50 }),
    ];
    for (const html of [render({ items, onReverse: noop }), render({ items, variant: "member" })]) {
      expect(html).toContain("Tug-of-war won · Buffalo");
      expect(html).toContain("Tug-of-war play · Buffalo");
      expect(html).not.toContain(">Reverse<");
    }
  });
});
