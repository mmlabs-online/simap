import { describe, expect, it } from "vitest";
import {
  bellForTab,
  faviconBadgeOn,
  formatUnread,
  isLiveCount,
  stripUnreadPrefix,
  tabUnreadTotal,
  withUnreadPrefix,
} from "./tab-title";

describe("tab-title", () => {
  it("formatUnread", () => {
    expect(formatUnread(0)).toBe("");
    expect(formatUnread(1)).toBe("(1) ");
    expect(formatUnread(99)).toBe("(99) ");
    expect(formatUnread(100)).toBe("(99+) ");
    expect(formatUnread(5000)).toBe("(99+) ");
    expect(formatUnread(-3)).toBe("");
    expect(formatUnread(Number.NaN)).toBe("");
  });

  it("withUnreadPrefix keeps base", () => {
    expect(withUnreadPrefix("simap", 3)).toBe("(3) simap");
    expect(withUnreadPrefix("simap", 0)).toBe("simap");
    expect(withUnreadPrefix("", 2)).toBe("(2) ");
  });

  it("stripUnreadPrefix", () => {
    expect(stripUnreadPrefix("(3) simap")).toBe("simap");
    expect(stripUnreadPrefix("(99+) simap")).toBe("simap");
    expect(stripUnreadPrefix("(x) simap")).toBe("(x) simap");
    expect(stripUnreadPrefix("Seats (3) simap")).toBe("Seats (3) simap");
  });

  it("isLiveCount: only while check-in is mounted, visible and published", () => {
    expect(isLiveCount({ checkinMounted: true, hidden: false, published: 0 })).toBe(true);
    expect(isLiveCount({ checkinMounted: false, hidden: false, published: 2 })).toBe(false);
    expect(isLiveCount({ checkinMounted: true, hidden: true, published: 2 })).toBe(false);
    expect(isLiveCount({ checkinMounted: true, hidden: false, published: null })).toBe(false);
  });

  it("tabUnreadTotal sums room, mentions and bell; clamps NaN and negatives to 0", () => {
    expect(tabUnreadTotal({ room: 1, mentions: 2, bell: 3 })).toBe(6);
    expect(tabUnreadTotal({ room: 0, mentions: 0, bell: 0 })).toBe(0);
    expect(tabUnreadTotal({ room: Number.NaN, mentions: -4, bell: 2 })).toBe(2);
  });

  it("bellForTab subtracts the provider's chat_mention unread while visible; clamps at 0; hidden uses the polled value", () => {
    expect(bellForTab({ hidden: false, provider: 3, providerChatMention: 1, polled: 5 })).toBe(2);
    expect(bellForTab({ hidden: false, provider: 1, providerChatMention: 4, polled: 5 })).toBe(0);
    expect(bellForTab({ hidden: true, provider: 3, providerChatMention: 1, polled: 5 })).toBe(5);
    expect(bellForTab({ hidden: true, provider: 3, providerChatMention: 1, polled: null })).toBe(2);
  });

  it("one unread mention in another room counts once, visible and hidden (D132)", () => {
    // Bell: 1 unread, which is the chat_mention. Server summary: mentions 1, notifications 0.
    const visible = bellForTab({
      hidden: false,
      provider: 1,
      providerChatMention: 1,
      polled: null,
    });
    const hidden = bellForTab({ hidden: true, provider: 1, providerChatMention: 1, polled: 0 });
    expect(tabUnreadTotal({ room: 0, mentions: 1, bell: visible })).toBe(1);
    expect(tabUnreadTotal({ room: 0, mentions: 1, bell: hidden })).toBe(1);
  });

  it("faviconBadgeOn is true exactly when formatUnread is non-empty", () => {
    for (const n of [0, 1, 99, 100, 150, Number.NaN, -1]) {
      expect(faviconBadgeOn(n)).toBe(formatUnread(n) !== "");
    }
    expect(faviconBadgeOn(0)).toBe(false);
    expect(faviconBadgeOn(1)).toBe(true);
    expect(faviconBadgeOn(150)).toBe(true);
  });
});
