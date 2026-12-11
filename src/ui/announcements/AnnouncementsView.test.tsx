import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AdminAnnouncement } from "@/lib/announcements/types";
import { announcementsCopy } from "../copy/announcements";
import { EMPTY_DRAFT } from "./announcement-form";
import { AnnouncementsView, type AnnouncementsViewProps } from "./AnnouncementsView";

const copy = announcementsCopy.admin;
const noop = () => {};
const item = (over: Partial<AdminAnnouncement> = {}): AdminAnnouncement => ({
  id: "1",
  title: "Big release",
  versionLabel: "v2",
  body: "B",
  publishedAt: "2026-12-01T03:00:00.000000Z",
  publishedBy: { sub: "secret-sub-123", displayName: "Lan" },
  withdrawnAt: null,
  current: false,
  closedCount: 3,
  ...over,
});
const ready = (items: AdminAnnouncement[], over = {}) => ({
  status: "ready" as const,
  items,
  errorCode: null,
  hasMore: false,
  loadingMore: false,
  moreErrorCode: null,
  ...over,
});
const render = (over: Partial<AnnouncementsViewProps> = {}) =>
  renderToStaticMarkup(
    <AnnouncementsView
      access="ok"
      history={ready([])}
      current={null}
      draft={EMPTY_DRAFT}
      errors={{}}
      notice={null}
      withdrawing={false}
      onRetry={noop}
      onLoadMore={noop}
      onField={noop}
      onPublish={noop}
      onWithdraw={noop}
      {...over}
    />,
  );

describe("AnnouncementsView", () => {
  it("forbidden: no-access alert, no form", () => {
    const html = render({ access: "forbidden" });
    expect(html).toContain(copy.noAccess);
    expect(html).toContain('role="alert"');
    expect(html).not.toContain("<form");
  });
  it("current card shows title, version chip, published time, sender, closed count and Withdraw", () => {
    const cur = item({ current: true });
    const html = render({ history: ready([cur]), current: cur });
    expect(html).toContain("Big release");
    expect(html).toContain("v2");
    expect(html).toContain("Sent by Lan");
    expect(html).toContain("01 Dec 2026, 10:00");
    expect(html).toContain("Closed by 3 accounts");
    expect(html).toContain(`>${copy.current.withdraw}<`);
  });
  it("no current: shows 'No current announcement' and no Withdraw", () => {
    const html = render();
    expect(html).toContain(copy.current.none);
    expect(html).not.toContain(`>${copy.current.withdraw}<`);
  });
  it("not_current notice renders in role=alert", () => {
    const html = render({ notice: { tone: "error", text: copy.notices.notCurrent } });
    expect(html).toMatch(/role="alert"[^>]*>A newer announcement has replaced this one\./);
  });
  it("field errors render with aria-invalid and aria-describedby; counters show over-limit text, aria-hidden", () => {
    const html = render({
      draft: { title: "a".repeat(81), versionLabel: "", body: "" },
      errors: { title: "invalid_title" },
    });
    expect(html).toContain('aria-invalid="true"');
    const id = /aria-describedby="([^"]+)"/.exec(html)![1];
    expect(html).toContain(`id="${id}"`);
    expect(html).toMatch(/aria-hidden="true"[^>]*>81\/80</);
  });
  it("preview shows the popup card without close controls, dialog or landmark", () => {
    const html = render({ draft: { title: "Hi", versionLabel: "v1", body: "Text" } });
    expect(html).toContain(copy.preview.heading);
    expect(html).toContain("What&#x27;s new");
    expect(html).toContain("Hi");
    expect(html).not.toContain("Close What&#x27;s new");
    expect(html).not.toContain("Got it");
    expect(html).not.toContain("<dialog");
    expect(html).not.toContain('<section aria-labelledby="§');
    expect(html.match(/<section/g)).toHaveLength(4);
  });
  it("publish form has writing hints: placeholders and the list helper line", () => {
    const html = render();
    expect(html).toContain(`placeholder="${copy.form.titlePlaceholder}"`);
    expect(html).toContain(`placeholder="${copy.form.versionPlaceholder}"`);
    expect(html).toContain('placeholder="- Your cookie balance');
    expect(html).toContain("Start a line with &quot;- &quot; for a list item");
  });
  it("empty draft shows the preview hint and no card", () => {
    const html = render();
    expect(html).toContain(copy.preview.empty);
    expect(html).not.toContain('<h2 class="text-subtitle');
  });
  it("history rows: sender (fallback for null), published, withdrawn or dash, closed count, no sub", () => {
    const html = render({
      history: ready([
        item({ id: "a", current: true, closedCount: 1 }),
        item({
          id: "b",
          title: "Old",
          withdrawnAt: "2026-12-02T03:00:00.000000Z",
          publishedBy: { sub: "secret-sub-123", displayName: null },
        }),
      ]),
    });
    expect(html).toContain(copy.history.currentChip);
    expect(html).toContain(`Sent by ${copy.senderFallback}`);
    expect(html).toContain("Closed by 1 account<");
    expect(html).toContain("Withdrawn 02 Dec 2026, 10:00");
    expect(html).toContain(">—<");
    expect(html).not.toContain("secret-sub");
  });
  it("Load more only when hasMore; a moreError shows with retry", () => {
    expect(render()).not.toContain(copy.history.loadMore);
    expect(render({ history: ready([item()], { hasMore: true }) })).toContain(
      copy.history.loadMore,
    );
    const html = render({
      history: ready([item()], { hasMore: true, moreErrorCode: "unavailable" }),
    });
    expect(html).toContain('role="alert"');
    expect(html).toContain(copy.retry);
  });
  it("history loading (aria-busy), error with Retry, empty state", () => {
    const base = { items: [], hasMore: false, loadingMore: false, moreErrorCode: null };
    expect(render({ history: { ...base, status: "loading", errorCode: null } })).toContain(
      'aria-busy="true"',
    );
    const err = render({ history: { ...base, status: "error", errorCode: "unavailable" } });
    expect(err).toContain(copy.retry);
    expect(err).toContain('role="alert"');
    expect(render()).toContain(copy.history.empty);
  });
});
