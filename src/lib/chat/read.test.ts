import { describe, expect, it } from "vitest";
import { markReadWait, rollbackLastRead, shouldMarkRead } from "./read";

const ok = {
  chatOpen: true,
  visible: true,
  atBottom: true,
  access: "member" as const,
  newestId: "10",
  lastReadId: "5" as string | null,
  unread: 5,
};

describe("shouldMarkRead", () => {
  it("true when everything lines up", () => {
    expect(shouldMarkRead(ok)).toBe(true);
    expect(shouldMarkRead({ ...ok, lastReadId: null })).toBe(true);
  });
  it("false when the tab is not chat, the document is hidden or the list is not at the bottom", () => {
    expect(shouldMarkRead({ ...ok, chatOpen: false })).toBe(false);
    expect(shouldMarkRead({ ...ok, visible: false })).toBe(false);
    expect(shouldMarkRead({ ...ok, atBottom: false })).toBe(false);
  });
  it("false for an unknown identity and for a super-admin", () => {
    expect(shouldMarkRead({ ...ok, access: null })).toBe(false);
    expect(shouldMarkRead({ ...ok, access: "super_admin" })).toBe(false);
  });
  it("false without messages, when newest <= lastReadId (BigInt) or unread is 0", () => {
    expect(shouldMarkRead({ ...ok, newestId: null })).toBe(false);
    expect(shouldMarkRead({ ...ok, newestId: "5" })).toBe(false);
    expect(shouldMarkRead({ ...ok, newestId: "9", lastReadId: "10" })).toBe(false);
    expect(shouldMarkRead({ ...ok, newestId: "10", lastReadId: "9" })).toBe(true);
    expect(shouldMarkRead({ ...ok, unread: 0 })).toBe(false);
  });
});

describe("rollbackLastRead", () => {
  it("restores the old id when the optimistic one is still current", () => {
    expect(rollbackLastRead("10", "10", "5")).toEqual({ lastReadId: "5", rolledBack: true });
    expect(rollbackLastRead("10", "10", null)).toEqual({ lastReadId: null, rolledBack: true });
  });
  it("keeps a newer id and does nothing when the optimistic id equalled the old one", () => {
    expect(rollbackLastRead("12", "10", "5")).toEqual({ lastReadId: "12", rolledBack: false });
    expect(rollbackLastRead("5", "5", "5")).toEqual({ lastReadId: "5", rolledBack: false });
  });
});

describe("markReadWait", () => {
  it("0 when nothing was sent or 3 s have passed, else the remainder", () => {
    expect(markReadWait(null, 1000)).toBe(0);
    expect(markReadWait(1000, 4000)).toBe(0);
    expect(markReadWait(1000, 5000)).toBe(0);
    expect(markReadWait(1000, 2000)).toBe(2000);
  });
});
