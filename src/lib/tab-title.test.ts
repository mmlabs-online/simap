import { describe, expect, it } from "vitest";
import { formatUnread, stripUnreadPrefix, isLiveCount, withUnreadPrefix } from "./tab-title";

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
});
