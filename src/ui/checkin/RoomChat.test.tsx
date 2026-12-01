import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ChatMessageDto } from "@/lib/chat/types";
import { chatCopy } from "../copy/chat";
import { apiErrorMessage } from "../copy/api";
import { RoomChat, type RoomChatActions } from "./RoomChat";
import type { ChatScroll } from "./useChatScroll";

const msg = (id: string, over: Partial<ChatMessageDto> = {}): ChatMessageDto => ({
  id,
  author: { memberId: "m2", displayName: "Nguyễn An", pixelLook: null },
  createdAt: "2026-12-01T05:30:00.000Z",
  body: `body ${id}`,
  deleted: false,
  ...over,
});
const scroll = (over: Partial<ChatScroll> = {}): ChatScroll => ({
  ref: { current: null },
  onScroll: () => {},
  atBottom: true,
  newBelow: false,
  jumpToNew: () => {},
  pinNext: () => {},
  ...over,
});
type Props = Parameters<typeof RoomChat>[0];
const render = (over: Partial<Props> = {}) =>
  renderToStaticMarkup(
    <RoomChat
      status="ready"
      messages={[msg("1")]}
      hasMore={false}
      loadingOlder={false}
      olderError={null}
      stale={false}
      ownMemberId={null}
      atlas={null}
      now={new Date("2026-12-01T06:00:00Z")}
      scroll={scroll()}
      announce={null}
      onRetry={() => {}}
      onLoadOlder={() => {}}
      {...over}
    />,
  );

describe("RoomChat", () => {
  it("loading is a status; error has an alert and Try again; empty text", () => {
    expect(render({ status: "loading" })).toMatch(/role="status"[^>]*>Loading messages/);
    const err = render({ status: "error" });
    expect(err).toContain('role="alert"');
    expect(err).toContain(chatCopy.retry);
    expect(render({ messages: [] })).toContain(chatCopy.empty);
  });
  it("a row shows the name, a UTC+7 time with dateTime, and the body", () => {
    const html = render();
    expect(html).toContain("<bdi");
    expect(html).toContain("Nguyễn An");
    expect(html).toContain('<time dateTime="2026-12-01T05:30:00.000Z"');
    expect(html).toContain(">12:30</time>");
    expect(html).toContain("body 1");
  });
  it("own rows are right-aligned and say You", () => {
    const html = render({ ownMemberId: "m2" });
    expect(html).toContain("flex-row-reverse");
    expect(html).toContain(">You</bdi>");
    expect(html).not.toContain("Nguyễn An");
    expect(render()).not.toContain("flex-row-reverse");
  });
  it("a deleted row shows Message deleted and no body", () => {
    const html = render({ messages: [msg("1", { deleted: true, body: null })] });
    expect(html).toContain(chatCopy.deleted);
    expect(html).toContain("Nguyễn An");
    expect(html).not.toContain("body 1");
  });
  it("a body with HTML renders escaped, as plain text", () => {
    const html = render({ messages: [msg("1", { body: "<b>x</b> https://a.b/c" })] });
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt; https://a.b/c");
    expect(html).not.toContain("<b>x");
    expect(html).not.toContain("<a ");
  });
  it("the body wrapper clips height and wraps anywhere; the name truncates inside bdi", () => {
    const html = render();
    for (const c of [
      "max-h-[20lh]",
      "overflow-y-auto",
      "overflow-x-hidden",
      "whitespace-pre-wrap",
      "[overflow-wrap:anywhere]",
    ]) {
      expect(html).toContain(c);
    }
    expect(html).toMatch(/<bdi class="truncate[^"]*"/);
  });
  it("day separators come in order with Today and Yesterday", () => {
    const html = render({
      messages: [msg("1", { createdAt: "2026-11-30T05:00:00Z" }), msg("2")],
    });
    expect(html.indexOf(chatCopy.yesterday)).toBeGreaterThan(-1);
    expect(html.indexOf(chatCopy.yesterday)).toBeLessThan(html.indexOf(chatCopy.today));
  });
  it("Load older button only when hasMore, else the end-of-history text", () => {
    const more = render({ hasMore: true });
    expect(more).toContain(chatCopy.loadOlder);
    expect(more).not.toContain(chatCopy.endOfHistory);
    const done = render();
    expect(done).toContain(chatCopy.endOfHistory);
    expect(done).not.toContain(chatCopy.loadOlder);
    expect(render({ hasMore: true, loadingOlder: true })).toContain(chatCopy.loadingOlder);
    expect(render({ hasMore: true, olderError: "internal" })).toContain(chatCopy.olderError);
  });
  it("New messages button only when newBelow", () => {
    expect(render({ scroll: scroll({ newBelow: true }) })).toContain(chatCopy.newMessages);
    expect(render()).not.toContain(chatCopy.newMessages);
  });
  it("stale notice and the polite announcement", () => {
    expect(render({ stale: true })).toContain(chatCopy.stale);
    expect(render()).not.toContain(chatCopy.stale);
    expect(render({ announce: "2 new messages" })).toMatch(
      /role="status" class="sr-only">2 new messages/,
    );
  });
  it("the list is a labelled, focusable region", () => {
    expect(render()).toMatch(/role="region" aria-label="Messages" tabindex="0"/);
  });
  describe("delete and composer slot", () => {
    const actions = (over: Partial<RoomChatActions> = {}): RoomChatActions => ({
      canDelete: (m) => m.id === "1",
      state: { kind: "idle", focusId: null },
      onAsk: () => {},
      onCancel: () => {},
      onConfirm: () => {},
      ...over,
    });
    const two = [msg("1"), msg("2")];
    it("no Delete without actions", () => {
      expect(render({ messages: two })).not.toContain(">Delete</button>");
    });
    it("Delete only where canDelete, with a contextual label", () => {
      const html = render({ messages: two, actions: actions() });
      expect(html.match(/>Delete<\/button>/g)).toHaveLength(1);
      expect(html).toContain(`aria-label="${chatCopy.deleteLabel("Nguyễn An", "12:30")}"`);
    });
    it("confirming row shows the question, Delete and Cancel", () => {
      const html = render({
        messages: two,
        actions: actions({ state: { kind: "confirming", id: "1" } }),
      });
      expect(html).toContain(chatCopy.deleteConfirm);
      expect(html).toContain(">Cancel</button>");
      expect(html).toContain("text-danger");
    });
    it("deleting row disables both buttons with aria-busy", () => {
      const html = render({
        messages: two,
        actions: actions({ state: { kind: "deleting", id: "1" } }),
      });
      expect(html.match(/disabled=""/g)?.length).toBeGreaterThanOrEqual(2);
      expect(html).toContain('aria-busy="true"');
    });
    it("failed row keeps the confirm and shows an alert", () => {
      const html = render({
        messages: two,
        actions: actions({ state: { kind: "failed", id: "1", code: "not_allowed" } }),
      });
      expect(html).toContain(chatCopy.deleteConfirm);
      expect(html).toContain(apiErrorMessage("not_allowed"));
      expect(html).toMatch(/role="alert"[^>]*>[^<]*not|role="alert"/);
    });
    it("a deleted row shows Message deleted and no Delete", () => {
      const html = render({
        messages: [msg("1", { deleted: true, body: null })],
        actions: actions({ canDelete: (m) => !m.deleted }),
      });
      expect(html).toContain(chatCopy.deleted);
      expect(html).not.toContain(">Delete</button>");
    });
    it("the composer slot comes after the scroll region", () => {
      const html = render({ composer: <p id="slot">composer</p> });
      expect(html.indexOf('id="slot"')).toBeGreaterThan(html.lastIndexOf("</ol>"));
    });
  });
});
