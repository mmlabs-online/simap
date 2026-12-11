import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { notificationsCopy } from "../copy/notifications";
import type { NotificationItem } from "./notifications-api";
import { NotificationBellView, type NotificationBellViewProps } from "./NotificationBellView";

const item = (over: Partial<NotificationItem> = {}): NotificationItem => ({
  id: "a",
  kind: "seat_assigned",
  entity: { type: "seat", id: "s1" },
  payload: { seat: "A-01", room: "R1" },
  readAt: null,
  createdAt: "2026-12-03T10:00:00.000000Z",
  ...over,
});

const render = (props: Partial<NotificationBellViewProps> = {}) =>
  renderToStaticMarkup(
    <NotificationBellView
      unread={0}
      open={false}
      items={[]}
      newIds={new Set()}
      now={Date.parse("2026-12-03T10:05:00.000Z")}
      nextCursor={null}
      status="ready"
      error={null}
      panelId="p1"
      headingId="h1"
      announcement={null}
      {...props}
    />,
  );

describe("NotificationBellView", () => {
  it("count pill is aria-hidden; the button name carries the count; icon filled only when unread", () => {
    const html = render({ unread: 3 });
    expect(html).toContain(`aria-label="${notificationsCopy.bell.label(3)}"`);
    expect(html).toMatch(/<span aria-hidden="true" class="[^"]*">3<\/span>/);
    expect(html).toMatch(/class="i f /);
    expect(render()).not.toMatch(/class="i f /);
    expect(render()).toContain(`aria-label="${notificationsCopy.title}"`);
  });

  it("no pill at 0; 9+ above 9, with the exact number in the name", () => {
    expect(render({ unread: 0 })).not.toContain("rounded-full border");
    const html = render({ unread: 12 });
    expect(html).toContain(">9+<");
    expect(html).toContain("Notifications, 12 unread");
  });

  it("trigger aria-expanded/aria-controls; the panel is a labelled region, not a dialog", () => {
    const closed = render();
    expect(closed).toContain('aria-expanded="false"');
    expect(closed).not.toContain("aria-controls");
    expect(closed).not.toContain("<section");
    const open = render({ open: true });
    expect(open).toContain('aria-expanded="true"');
    expect(open).toContain('aria-controls="p1"');
    expect(open).toMatch(/<section id="p1" aria-labelledby="h1"/);
    expect(open).toMatch(/<h2 id="h1" tabindex="-1"/);
    expect(open).not.toContain('role="dialog"');
    expect(open).not.toContain('role="menu"');
    expect(open).toContain('data-slot="notification-panel"');
  });

  it("items are links; a null href renders without a link; New chip and sr-only text only on new rows", () => {
    const html = render({
      open: true,
      unread: 1,
      items: [
        item({ id: "a" }),
        item({ id: "b", readAt: "x", kind: "seat_released" }),
        item({ id: "c", kind: "from_the_future" }),
      ],
      newIds: new Set(["a"]),
    });
    expect(html).toContain('href="/checkin?room=R1&amp;seat=A-01"');
    expect(html).toContain('href="/portal?tab=seat"');
    expect(html.split("<a ").length - 1).toBe(2);
    expect(html).toContain(notificationsCopy.unknown);
    expect(html.split(`>${notificationsCopy.newChip}<`).length - 1).toBe(1);
    expect(html.split(notificationsCopy.unreadSr).length - 1).toBe(1);
  });

  it("a chat_mention row renders as a link with its text and time", () => {
    const room = "44444444-4444-4444-8444-444444444444";
    const html = render({
      open: true,
      items: [
        item({
          kind: "chat_mention",
          entity: { type: "room", id: room },
          payload: { room: "C302", sender: "Lan", excerpt: "hi" },
        }),
      ],
    });
    expect(html).toContain(`href="/checkin?roomId=${room}"`);
    expect(html).toContain("Lan mentioned you in C302: &quot;hi&quot;");
    expect(html).toContain("5 min ago");
  });

  it("time element has dateTime and an absolute title", () => {
    const html = render({ open: true, items: [item()] });
    expect(html).toContain(
      '<time dateTime="2026-12-03T10:00:00.000000Z" title="03 Dec 2026, 17:00">',
    );
    expect(html).toContain("5 min ago");
  });

  it("Mark all read is disabled at 0 unread; Load more only with a cursor", () => {
    const none = render({ open: true, items: [item({ readAt: "x" })] });
    expect(/<button[^>]*disabled=""[^>]*>Mark all read/.test(none)).toBe(true);
    expect(none).not.toContain(notificationsCopy.loadMore);
    const some = render({ open: true, unread: 2, items: [item()], nextCursor: "c" });
    expect(/<button[^>]*disabled=""[^>]*>Mark all read/.test(some)).toBe(false);
    expect(some).toContain(notificationsCopy.loadMore);
  });

  it("empty shows the text and retention hint; loading is aria-busy; error is an alert with Try again", () => {
    const empty = render({ open: true });
    expect(empty).toContain(notificationsCopy.empty);
    expect(empty).toContain(notificationsCopy.retentionHint);
    const loading = render({ open: true, status: "loading" });
    expect(loading).toContain('aria-busy="true"');
    expect(loading).toContain(notificationsCopy.loading);
    const error = render({ open: true, status: "error" });
    expect(error).toContain('role="alert"');
    expect(error).toContain(notificationsCopy.retry);
    const inline = render({ open: true, items: [item()], error: "markAll" });
    expect(inline).toContain(notificationsCopy.errors.markAll);
  });

  it("always renders a polite status region; it carries the announcement", () => {
    for (const open of [false, true]) {
      const empty = render({ open });
      expect(empty).toMatch(/<p role="status" class="sr-only"><\/p>/);
      const html = render({ open, announcement: "1 new notification" });
      expect(html).toMatch(/<p role="status" class="sr-only">1 new notification<\/p>/);
      expect(html).not.toContain('role="alert"');
    }
  });
});
