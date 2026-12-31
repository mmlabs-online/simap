import { fromAvatarLook } from "@/lib/sprites/character";
import { derivedChoice, lookFromChoice } from "@/lib/sprites/pixel-look";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ChatMessageDto } from "@/lib/chat/types";
import { chatCopy } from "../copy/chat";
import { apiErrorMessage } from "../copy/api";
import { RoomChat, type RoomChatActions } from "./RoomChat";
import type { ChatImages } from "./useChatImages";
import type { ChatScroll } from "./useChatScroll";

const msg = (id: string, over: Partial<ChatMessageDto> = {}): ChatMessageDto => ({
  id,
  author: {
    memberId: "m2",
    displayName: "Nguyễn An",
    character: fromAvatarLook(lookFromChoice(derivedChoice("t"))),
    hasPhoto: false,
    photoVersion: 0,
  },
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
const UNSEND = 'aria-label="Unsend message from';
const UNSEND_RE = /aria-label="Unsend message from/g;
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
  it("the hint slot renders in the ready state, before the composer", () => {
    const html = render({ hint: <i>HINT</i>, composer: <b>COMPOSER</b> });
    expect(html).toContain("HINT");
    expect(html.indexOf("HINT")).toBeLessThan(html.indexOf("COMPOSER"));
  });
  it("no hint prop renders nothing extra; loading and error do not render the hint", () => {
    expect(render()).not.toContain("HINT");
    expect(render({ status: "loading", hint: <i>HINT</i> })).not.toContain("HINT");
    expect(render({ status: "error", hint: <i>HINT</i> })).not.toContain("HINT");
  });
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
  it("a deleted row shows Message unsent, name and time, dashed italic bubble, no body", () => {
    const html = render({ messages: [msg("1", { deleted: true, body: null })] });
    expect(html).toContain(chatCopy.deleted);
    expect(html).toContain("Message unsent");
    expect(html).toContain(">12:30</time>");
    expect(html).toContain("border-dashed");
    expect(html).toContain("italic");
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
  it("message scroller is a positioned containing block (BUG-013)", () => {
    const html = render({ messages: [msg("1"), msg("2")] });
    const open = /<div[^>]*role="region"[^>]*>/.exec(html);
    expect(open).not.toBeNull();
    const cls = /class="([^"]*)"/.exec(open![0])![1].split(" ");
    expect(cls).toContain("overflow-y-auto");
    expect(cls).toContain("relative");
    // the absolute sr-only continuation span must sit inside that scroller
    const inside = html.slice(html.indexOf(open![0]));
    expect(inside).toContain('<span class="sr-only">');
  });
  describe("grouping and avatars", () => {
    const other = (id: string, who = "m3", over: Partial<ChatMessageDto> = {}) =>
      msg(id, {
        author: {
          memberId: who,
          displayName: "Lê Bình",
          character: fromAvatarLook(lookFromChoice(derivedChoice("t"))),
          hasPhoto: false,
          photoVersion: 0,
        },
        ...over,
      });
    const heads = (html: string) =>
      html.match(/<span aria-hidden="true" class="flex size-8/g)?.length;
    it("a same-author run shows one avatar and one name", () => {
      const html = render({ messages: [msg("1"), msg("2")] });
      expect(html.match(/<bdi/g)).toHaveLength(1);
      expect(heads(html)).toBe(1);
    });
    it("another author starts a new group", () => {
      const html = render({ messages: [msg("1"), other("2"), msg("3")] });
      expect(html.match(/<bdi/g)).toHaveLength(3);
    });
    it("a day separator starts a new group", () => {
      const html = render({
        messages: [msg("1", { createdAt: "2026-11-30T05:30:00.000Z" }), msg("2")],
      });
      expect(html.match(/<bdi/g)).toHaveLength(2);
    });
    it("a deleted message stays in its author's group", () => {
      const html = render({
        messages: [msg("1"), msg("2", { deleted: true, body: null }), msg("3")],
      });
      expect(html.match(/<bdi/g)).toHaveLength(1);
    });
    it("continuation rows keep an empty gutter of the same width", () => {
      const html = render({ messages: [msg("1"), msg("2")] });
      expect(html).toContain('<div class="flex w-11 shrink-0');
      expect(html).toContain('<span aria-hidden="true" class="w-11 shrink-0"></span>');
    });
    it("one time per group, under the avatar, equal to the first message's time", () => {
      const html = render({
        messages: [msg("1"), msg("2", { createdAt: "2026-12-01T05:34:00.000Z" })],
      });
      expect(html.match(/<time/g)).toHaveLength(1);
      expect(html).toContain(">12:30</time>");
      expect(html).not.toContain(">12:34</time>");
      expect(html.indexOf("<time")).toBeLessThan(html.indexOf("<bdi"));
      expect(html).not.toMatch(/<p[^>]*>(?:(?!<\/p>).)*<time/);
    });
    it("continuation rows carry an sr-only name and their own time", () => {
      const html = render({
        messages: [msg("1"), msg("2", { createdAt: "2026-12-01T05:34:00.000Z" })],
      });
      expect(html).toMatch(/<span class="sr-only">Nguyễn An, (<!-- -->)?12:34/);
    });
    it("a continuation's Unsend label uses its own time", () => {
      const html = render({
        messages: [msg("1"), msg("2", { createdAt: "2026-12-01T05:34:00.000Z" })],
        actions: {
          canDelete: (m) => m.id === "2",
          state: { kind: "idle", focusId: null },
          onAsk: () => {},
          onCancel: () => {},
          onConfirm: () => {},
        },
      });
      expect(html).toContain(`aria-label="${chatCopy.deleteLabel("Nguyễn An", "12:34")}"`);
    });
    it("photoUrl resolver drives the avatar", () => {
      const withUrl = render({ photoUrl: () => "blob:x" });
      expect(withUrl).toContain('<img src="blob:x"');
      expect(render()).not.toContain("<img");
    });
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
    it("no Unsend without actions", () => {
      expect(render({ messages: two })).not.toContain(UNSEND);
    });
    it("Unsend is an icon-only button with the per-message label inside the reveal wrapper", () => {
      const html = render({ messages: two, actions: actions() });
      expect(html.match(UNSEND_RE)).toHaveLength(1);
      expect(html).not.toContain(">Unsend</button>");
      expect(html).toContain(`aria-label="${chatCopy.deleteLabel("Nguyễn An", "12:30")}"`);
      expect(html).toContain("undo");
      const wrapper = html.match(/<span class="([^"]*opacity-0[^"]*)"><button/)?.[1] ?? "";
      for (const c of [
        "opacity-0",
        "pointer-events-none",
        "group-hover/msg:opacity-100",
        "group-focus-within/msg:opacity-100",
        "group-data-[revealed]/msg:opacity-100",
      ]) {
        expect(wrapper).toContain(c);
      }
      expect(wrapper).not.toMatch(/(^| )hidden( |$)/);
      expect(html).toContain("group/msg");
    });
    it("own row and Admin-style canDelete on others' rows both get Unsend", () => {
      const html = render({
        messages: [
          msg("1", {
            author: {
              memberId: "m1",
              displayName: "A",
              character: fromAvatarLook(lookFromChoice(derivedChoice("t"))),
              hasPhoto: false,
              photoVersion: 0,
            },
          }),
          msg("2"),
        ],
        ownMemberId: "m1",
        actions: actions({ canDelete: () => true }),
      });
      expect(html.match(UNSEND_RE)).toHaveLength(2);
    });
    it("Unsend is a small icon with no hover fill, a 44 px hit area and a hover tooltip", () => {
      const html = render({ messages: two, actions: actions() });
      const btn = /<button[^>]*aria-label="Unsend message[^"]*"[^>]*>/.exec(html)![0];
      expect(btn).toContain("size-6");
      expect(btn).toContain("before:h-control");
      expect(btn).toContain("before:-inset-x-1");
      expect(btn).not.toMatch(/hover:bg-|state-layer|(?<!:)size-control /);
      expect(html).toContain('style="font-size:16px" aria-hidden="true">undo<');
      expect(html).toMatch(
        /data-slot="unsend-tooltip"[^>]*group-hover\/unsend:opacity-100[^>]*>Unsend<\/span>/,
      );
    });
    it("the chat never scrolls sideways: x overflow hidden, tooltip opens toward the bubble", () => {
      const html = render({ messages: two, actions: actions() });
      expect(html).toMatch(/class="[^"]*overflow-x-hidden overflow-y-auto overscroll-contain/);
      expect(html).toMatch(/data-slot="unsend-tooltip" class="[^"]*bottom-full mb-1 right-0/);
      const own = render({
        messages: [msg("1", { author: { ...msg("1").author, memberId: "me" } })],
        ownMemberId: "me",
        actions: actions(),
      });
      expect(own).toMatch(/data-slot="unsend-tooltip" class="[^"]*bottom-full mb-1 left-0/);
    });
    it("the bubble row never wraps the Unsend button; only the confirm row wraps", () => {
      const idle = render({ messages: two, actions: actions() });
      expect(idle).not.toContain("flex-wrap");
      expect(idle).toContain("flex-nowrap");
      const confirm = render({
        messages: two,
        actions: actions({ state: { kind: "confirming", id: "1" } }),
      });
      expect(confirm.match(/flex max-w-full items-center gap-1 flex-wrap/g)).toHaveLength(1);
    });
    it("no row is revealed at rest (no data-revealed)", () => {
      expect(render({ messages: two, actions: actions() })).not.toContain("data-revealed");
    });
    it("the confirm group is not inside the opacity-0 wrapper", () => {
      const html = render({
        messages: two,
        actions: actions({ state: { kind: "confirming", id: "1" } }),
      });
      expect(html).not.toContain("opacity-0");
      expect(html).toContain(chatCopy.deleteConfirm);
    });
    it("after cancel the idle button has autofocus inside the reveal wrapper", () => {
      const html = render({
        messages: two,
        actions: actions({ state: { kind: "idle", focusId: "1" } }),
      });
      expect(html).toMatch(/<span class="[^"]*opacity-0[^"]*"><button[^>]*autofocus/i);
    });
    it("confirming row shows the question, Unsend and Cancel", () => {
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
    it("a deleted row shows Message unsent and no Unsend", () => {
      const html = render({
        messages: [msg("1", { deleted: true, body: null })],
        actions: actions({ canDelete: (m) => !m.deleted }),
      });
      expect(html).toContain(chatCopy.deleted);
      expect(html).not.toContain(UNSEND);
    });
    it("the composer slot comes after the scroll region", () => {
      const html = render({ composer: <p id="slot">composer</p> });
      expect(html.indexOf('id="slot"')).toBeGreaterThan(html.lastIndexOf("</ol>"));
    });
  });
});

describe("RoomChat avatar without a seat (D100)", () => {
  const author = (hasSeat?: boolean) => ({
    memberId: "m2",
    displayName: "B",
    character: fromAvatarLook(lookFromChoice(derivedChoice("t"))),
    hasPhoto: false,
    photoVersion: 0,
    ...(hasSeat === undefined ? {} : { hasSeat }),
  });
  it("dims the avatar and adds a text cue when the author has no seat in the room", () => {
    const html = render({ messages: [msg("1", { author: author(false) })] });
    expect(html).toMatch(/data-slot="no-seat"[^>]*class="flex-none opacity-50"/);
    expect(html).toContain(`<span class="sr-only">${chatCopy.noSeatHere}</span>`);
  });
  it("keeps the avatar plain in a lobby, where nobody has a seat", () => {
    const html = render({ lobby: true, messages: [msg("1", { author: author(false) })] });
    expect(html).not.toContain('data-slot="no-seat"');
    expect(html).not.toContain("opacity-50");
    expect(html).not.toContain(chatCopy.noSeatHere);
  });
  it("keeps the avatar plain with a seat or when the flag is missing", () => {
    for (const a of [author(true), author()]) {
      const html = render({ messages: [msg("1", { author: a })] });
      expect(html).not.toContain('data-slot="no-seat"');
      expect(html).not.toContain(chatCopy.noSeatHere);
    }
  });
});

describe("RoomChat message text size", () => {
  it("message text is 14 px (text-label) at normal weight", () => {
    expect(render()).toMatch(/<p class="[^"]*text-label font-normal leading-5[^"]*">/);
    expect(render()).not.toMatch(/<p class="[^"]*text-body[^"]*">/);
  });

  describe("mentions", () => {
    const withMention = (over: Partial<ChatMessageDto> = {}) =>
      msg("1", {
        body: "hi @An <b>x</b> https://a.b",
        mentions: [{ memberId: "m9", displayName: "Nguyễn Văn An", start: 3, end: 6 }],
        ...over,
      });
    it("renders mentions as highlighted @current names inside the plain-text body (no links, text nodes only)", () => {
      const html = render({ messages: [withMention()] });
      expect(html).toContain("@<bdi>Nguyễn Văn An</bdi>");
      expect(html).toContain("text-info bg-info-tint");
      expect(html).toContain("&lt;b&gt;x&lt;/b&gt; https://a.b");
      expect(html).not.toContain("<a ");
      expect(html).not.toContain("<b>");
    });
    it("a mention of the viewer has the viewer style and a 'Mentions you' cue on the bubble; others' mentions do not", () => {
      const mine = render({ messages: [withMention()], ownMemberId: "m9" });
      expect(mine).toContain("data-mentions-viewer");
      expect(mine).toContain("bg-info text-surface");
      expect(mine).toContain("border-info");
      expect(mine).toContain(`>${chatCopy.mentionsYou}</span>`);
      const others = render({ messages: [withMention()], ownMemberId: "m5" });
      expect(others).not.toContain("data-mentions-viewer");
      expect(others).not.toContain(chatCopy.mentionsYou);
      expect(others).not.toContain("bg-info text-surface");
    });
    it("no viewer marking for a super-admin (ownMemberId null)", () => {
      const html = render({ messages: [withMention()], ownMemberId: null });
      expect(html).not.toContain("data-mentions-viewer");
      expect(html).toContain("data-mention");
    });
    it("a deleted message shows 'Message unsent' and no mention", () => {
      const html = render({
        messages: [withMention({ deleted: true, body: null, mentions: [] })],
        ownMemberId: "m9",
      });
      expect(html).toContain(chatCopy.deleted);
      expect(html).not.toContain("data-mention");
      expect(html).not.toContain(chatCopy.mentionsYou);
    });
  });
});

describe("RoomChat Thanks (PTS-07)", () => {
  const thank = { can: (id: string) => id !== "m1", open: () => {} };
  it("shows Send a cookie in the header of another author's first message only", () => {
    const html = render({ messages: [msg("1"), msg("2")], thank });
    expect(html.match(/aria-label="Send a cookie to Nguyễn An"/g)).toHaveLength(1);
  });
  it("none on own messages, with ownMemberId null and can false, or without thank", () => {
    expect(render({ messages: [msg("1")], ownMemberId: "m2", thank })).not.toContain(
      "Send a cookie to ",
    );
    expect(
      render({ messages: [msg("1")], thank: { can: () => false, open: () => {} } }),
    ).not.toContain("Send a cookie to ");
    expect(render({ messages: [msg("1")] })).not.toContain("Send a cookie to ");
  });
  it("with ownMemberId null the control decides (unknown viewer hides it via can)", () => {
    const hidden = { can: (_id: string) => false, open: () => {} };
    expect(render({ ownMemberId: null, thank: hidden })).not.toContain("Send a cookie to ");
  });

  describe("image messages", () => {
    const image = (id: string, over: Partial<ChatMessageDto> = {}) =>
      msg(id, { body: "", image: { width: 480, height: 240 }, ...over });
    const images = (url: string | null): ChatImages => ({
      url: () => url,
      status: () => (url ? "ready" : "loading"),
      request: () => {},
    });
    it("a ready image row is a labelled button with a sized img and no body paragraph", () => {
      const html = render({ messages: [image("1")], images: images("blob:x") });
      expect(html).toContain('aria-label="Image from Nguyễn An at 12:30"');
      expect(html).toContain('<img src="blob:x" alt=""');
      expect(html).toContain("width:240px;aspect-ratio:240 / 120");
      expect(html).not.toContain("whitespace-pre-wrap");
    });
    it("without an images prop it still renders a placeholder of the right size", () => {
      const html = render({ messages: [image("1")] });
      expect(html).toContain("width:240px;aspect-ratio:240 / 120");
      expect(html).not.toContain("<img");
    });
    it("an unsent image message shows Message unsent and no image", () => {
      const html = render({
        messages: [image("1", { deleted: true, body: null, image: null })],
        images: images("blob:x"),
      });
      expect(html).toContain(chatCopy.deleted);
      expect(html).not.toContain("<img");
      expect(html).not.toContain("Image from");
    });
  });
});

describe("RoomChat Gift cookies (PTS-16)", () => {
  const gift = { can: (id: string) => id !== "m1", open: () => {} };
  it("shows Gift cookies in the header of another author's first message only", () => {
    const html = render({ messages: [msg("1"), msg("2")], gift });
    expect(html.match(/aria-label="Gift cookies to Nguyễn An"/g)).toHaveLength(1);
  });
  it("none on own messages, when can is false, or without gift", () => {
    expect(render({ messages: [msg("1")], ownMemberId: "m2", gift })).not.toContain(
      "Gift cookies to ",
    );
    expect(
      render({ messages: [msg("1")], gift: { can: () => false, open: () => {} } }),
    ).not.toContain("Gift cookies to ");
    expect(render({ messages: [msg("1")] })).not.toContain("Gift cookies to ");
  });
});

describe("RoomChat mute button (PRE-08)", () => {
  const mute = (over: Partial<NonNullable<Props["mute"]>> = {}): NonNullable<Props["mute"]> => ({
    view: { votes: [], declinedVotes: [], muted: [], mine: null },
    ownId: "m1",
    dialog: null,
    onAsk: () => {},
    onClose: () => {},
    onStart: () => {},
    voting: null,
    voteError: null,
    onVote: () => {},
    announce: null,
    ...over,
  });
  const START = 'aria-label="Start a vote to mute Nguyễn An"';

  it("follows Thank and Gift, on the first row of a run only", () => {
    const thank = { can: () => true, open: () => {} };
    const html = render({ messages: [msg("1"), msg("2")], mute: mute(), thank, gift: thank });
    expect(html.match(new RegExp(START, "g"))).toHaveLength(1);
    expect(html.indexOf(START)).toBeGreaterThan(html.indexOf('aria-label="Gift cookies to'));
  });

  it("is not there on own messages, for an unknown viewer or without mute", () => {
    expect(render({ mute: mute(), ownMemberId: "m2" })).not.toContain(START);
    expect(render({ mute: mute({ ownId: "m2" }) })).not.toContain(START);
    expect(render({ mute: mute({ ownId: null }) })).not.toContain("Start a vote");
    expect(render()).not.toContain("Start a vote");
    expect(render()).not.toContain("data-mute-news");
  });

  it("says in its label why it is unavailable", () => {
    const vote = {
      id: "v1",
      target: { memberId: "m2", displayName: "Nguyễn An" },
      count: 1,
      voted: true,
      declines: 0,
      declined: false,
      until: Date.now() + 1000,
    };
    const html = render({
      mute: mute({ view: { votes: [vote], declinedVotes: [], muted: [], mine: null } }),
    });
    expect(html).toMatch(/aria-label="A vote to mute Nguyễn An is open"[^>]*aria-disabled="true"/);
  });

  it("shows the cards under the list and before the composer", () => {
    const view = {
      votes: [],
      declinedVotes: [],
      muted: [{ memberId: "m2", displayName: "An", endsAt: "x", until: 1 }],
      mine: null,
    };
    const html = render({ mute: mute({ view }), composer: <b>COMPOSER</b> });
    expect(html.indexOf("is muted in chat until")).toBeGreaterThan(html.indexOf("</ol>"));
    expect(html.indexOf("is muted in chat until")).toBeLessThan(html.indexOf("COMPOSER"));
  });
});
