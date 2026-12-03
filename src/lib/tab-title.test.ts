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

  it("bellForTab: visible uses the provider; hidden uses the polled value when there is one", () => {
    expect(bellForTab({ hidden: false, provider: 1, polled: 5 })).toBe(1);
    expect(bellForTab({ hidden: true, provider: 1, polled: 5 })).toBe(5);
    expect(bellForTab({ hidden: true, provider: 1, polled: null })).toBe(1);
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
