import { describe, expect, it } from "vitest";
import {
  applyAnnouncementClose,
  applyAnnouncementRead,
  initialAnnouncementState,
  isBannerVisible,
  readAnnouncementField,
} from "./member-state";
import type { MemberAnnouncement } from "./types";

const A: MemberAnnouncement = {
  id: "0190a000-0000-7000-8000-000000000001",
  title: "t",
  versionLabel: "1.2",
  body: "b",
  publishedAt: "2026-12-10T00:00:00.000000Z",
  closed: false,
};
const B = { ...A, id: "0190a000-0000-7000-8000-000000000002" };

describe("readAnnouncementField", () => {
  it("absent -> undefined, null -> null, valid -> the six keys", () => {
    expect(readAnnouncementField({})).toBeUndefined();
    expect(readAnnouncementField({ announcement: null })).toBeNull();
    const out = readAnnouncementField({ announcement: { ...A, extra: 1 } });
    expect(out).toEqual(A);
    expect(Object.keys(out!)).toHaveLength(6);
  });

  it("malformed -> undefined", () => {
    for (const bad of [
      { ...A, id: "nope" },
      { ...A, id: A.id.toUpperCase() },
      { ...A, closed: undefined },
      { ...A, title: 1 },
      { ...A, versionLabel: 3 },
      "x",
      [],
    ])
      expect(readAnnouncementField({ announcement: bad })).toBeUndefined();
  });
});

describe("announcement state", () => {
  it("initial undefined/null: nothing visible", () => {
    for (const r of [undefined, null]) {
      const s = initialAnnouncementState(r);
      expect(s.current).toBeNull();
      expect(isBannerVisible(s)).toBe(false);
    }
  });

  it("a fresh read with closed:false is visible, closed:true hidden", () => {
    expect(isBannerVisible(initialAnnouncementState(A))).toBe(true);
    expect(isBannerVisible(initialAnnouncementState({ ...A, closed: true }))).toBe(false);
  });

  it("read: undefined keeps, null clears, object replaces", () => {
    const s = initialAnnouncementState(A);
    expect(applyAnnouncementRead(s, undefined)).toBe(s);
    expect(applyAnnouncementRead(s, null).current).toBeNull();
    expect(applyAnnouncementRead(s, B).current).toBe(B);
  });

  it("local close hides; same id read with closed:false stays hidden; a new id is visible", () => {
    let s = applyAnnouncementClose(initialAnnouncementState(A), A.id);
    expect(isBannerVisible(s)).toBe(false);
    s = applyAnnouncementRead(s, { ...A, closed: false });
    expect(isBannerVisible(s)).toBe(false);
    s = applyAnnouncementRead(s, B);
    expect(isBannerVisible(s)).toBe(true);
  });
});
