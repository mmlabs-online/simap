import { describe, expect, it } from "vitest";
import type { AdminAnnouncement } from "@/lib/announcements/types";
import { apiErrorMessage } from "../copy/api";
import { announcementsCopy } from "../copy/announcements";
import {
  canManageAnnouncements,
  currentOf,
  senderLabel,
  withdrawErrorText,
} from "./announcements-state";

const a = (over: Partial<AdminAnnouncement> = {}): AdminAnnouncement => ({
  id: "1",
  title: "T",
  versionLabel: null,
  body: "B",
  publishedAt: "2026-12-01T00:00:00.000000Z",
  publishedBy: { sub: "secret-sub", displayName: "Lan" },
  withdrawnAt: null,
  current: false,
  closedCount: 0,
  ...over,
});

describe("announcements-state", () => {
  it("canManageAnnouncements: admin true; manager, user, null false", () => {
    expect(canManageAnnouncements("admin")).toBe(true);
    expect(canManageAnnouncements("manager")).toBe(false);
    expect(canManageAnnouncements("user")).toBe(false);
    expect(canManageAnnouncements(null)).toBe(false);
  });
  it("currentOf uses the flag, not the position", () => {
    expect(currentOf([a({ withdrawnAt: "x" }), a({ id: "2" })])).toBeNull();
    expect(currentOf([a(), a({ id: "2", current: true })])?.id).toBe("2");
  });
  it("senderLabel: displayName, or the super-admin fallback for null; never the sub", () => {
    expect(senderLabel(a())).toBe("Lan");
    const none = senderLabel(a({ publishedBy: { sub: "secret-sub", displayName: null } }));
    expect(none).toBe(announcementsCopy.admin.senderFallback);
    expect(none).not.toContain("secret");
  });
  it("withdrawErrorText: not_current, not_found, other", () => {
    expect(withdrawErrorText("not_current")).toBe(announcementsCopy.admin.notices.notCurrent);
    expect(withdrawErrorText("not_found")).toBe(announcementsCopy.admin.notices.gone);
    expect(withdrawErrorText("unavailable")).toBe(apiErrorMessage("unavailable"));
  });
});
