import { describe, expect, it } from "vitest";
import type { MemberSyncState } from "@/lib/members/types";
import { apiCopy } from "../copy/api";
import { membersCopy } from "../copy/members";
import { syncErrorMessage, syncLabel } from "./member-sync-state";

const state = (o: Partial<MemberSyncState> = {}): MemberSyncState => ({
  enabled: true,
  lastSuccessAt: null,
  lastAttemptAt: null,
  lastResult: null,
  counts: null,
  ...o,
});
const NOW = new Date("2026-11-30T10:00:00Z");

describe("syncLabel", () => {
  it("never synced, just now, minutes ago", () => {
    expect(syncLabel(state(), NOW)).toBe(membersCopy.sync.never);
    expect(syncLabel(state({ lastSuccessAt: "2026-11-30T09:59:40Z" }), NOW)).toBe(
      membersCopy.sync.justNow,
    );
    expect(syncLabel(state({ lastSuccessAt: "2026-11-30T09:15:00Z" }), NOW)).toBe(
      membersCopy.sync.minutesAgo(45),
    );
  });
  it("older than an hour shows the date in UTC+7", () => {
    // 2026-11-30T18:30Z is 01:30 on 1 Dec in UTC+7.
    expect(
      syncLabel(state({ lastSuccessAt: "2026-11-30T18:30:00Z" }), new Date("2026-12-02T00:00:00Z")),
    ).toBe(membersCopy.sync.at("01 Dec 2026, 01:30"));
  });
});

describe("syncErrorMessage", () => {
  it("maps a call error code, else the stored result; ok and null give no line", () => {
    expect(syncErrorMessage(state(), "sync_in_progress")).toBe(apiCopy.errors.sync_in_progress);
    expect(syncErrorMessage(state({ lastResult: "rate_limited" }), null)).toBe(
      apiCopy.errors.rate_limited,
    );
    expect(syncErrorMessage(state({ lastResult: "identity_unavailable" }), "rate_limited")).toBe(
      apiCopy.errors.rate_limited,
    );
    expect(syncErrorMessage(state({ lastResult: "ok" }), null)).toBeNull();
    expect(syncErrorMessage(state(), null)).toBeNull();
  });
});
