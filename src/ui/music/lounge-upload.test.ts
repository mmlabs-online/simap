import { describe, expect, it } from "vitest";
import { MUSIC_LIMITS } from "@/lib/music/types";
import { apiCopy } from "../copy/api";
import { musicCopy } from "../copy/music";
import {
  loungeBlockedText,
  loungeQuotaText,
  loungeUploadEffects,
  loungeUploadGate,
  loungeUploadMessage,
} from "./lounge-upload";
import { emptyUploadForm, pickFile, setTitle, type UploadForm } from "./music-state";

const copy = musicCopy.lounge;
const MB = 1024 ** 2;
const file = (name: string, size = 1000) => {
  const f = new File([new Uint8Array(1)], name);
  Object.defineProperty(f, "size", { value: size });
  return f;
};
const ready = (over: Partial<UploadForm> = {}): UploadForm => ({
  ...pickFile(emptyUploadForm(), file("Bài ca.mp3"), { mp3Only: true }),
  licence: true,
  ...over,
});
const ctx = { busy: false, quota: null, full: false };
const reason = (g: ReturnType<typeof loungeUploadGate>) => (g.open ? "open" : g.reason);

describe("loungeUploadGate", () => {
  it("gate: noFile, badType, tooLarge, title (empty, 101 chars), licence; open when all set", () => {
    expect(reason(loungeUploadGate(emptyUploadForm(), ctx))).toBe("noFile");
    const m4a = pickFile(emptyUploadForm(), file("a.m4a"), { mp3Only: true });
    expect(reason(loungeUploadGate({ ...m4a, licence: true }, ctx))).toBe("badType");
    const big = ready({ fileProblem: "tooLarge" });
    expect(reason(loungeUploadGate(big, ctx))).toBe("tooLarge");
    expect(reason(loungeUploadGate(setTitle(ready(), ""), ctx))).toBe("title");
    expect(reason(loungeUploadGate(setTitle(ready(), "x".repeat(101)), ctx))).toBe("title");
    expect(reason(loungeUploadGate(ready({ licence: false }), ctx))).toBe("licence");
    expect(reason(loungeUploadGate(ready(), ctx))).toBe("open");
  });
  it("gate: closed with licence until ticked, open after", () => {
    expect(reason(loungeUploadGate(ready({ licence: false }), ctx))).toBe("licence");
    expect(loungeUploadGate(ready({ licence: true }), ctx).open).toBe(true);
  });
  it("gate: a file that does not fit the member quota is closed with full; a null quota skips the pre-check", () => {
    const f = ready({ fileSize: 10 * MB });
    const limitBytes = MUSIC_LIMITS.memberBytes;
    expect(
      reason(loungeUploadGate(f, { ...ctx, quota: { usedBytes: 495 * MB, limitBytes } })),
    ).toBe("full");
    expect(
      reason(loungeUploadGate(f, { ...ctx, quota: { usedBytes: 490 * MB, limitBytes } })),
    ).toBe("open");
    expect(reason(loungeUploadGate(f, ctx))).toBe("open");
  });
  it("gate: a full queue is closed with queueFull; busy wins", () => {
    expect(reason(loungeUploadGate(ready(), { ...ctx, full: true }))).toBe("queueFull");
    expect(reason(loungeUploadGate(ready(), { ...ctx, full: true, busy: true }))).toBe("busy");
  });
});

describe("lounge upload text", () => {
  it("blockedText: lounge wording for noFile/badType/full/queueFull, the shared wording for title/licence/tooLarge", () => {
    expect(loungeBlockedText("noFile")).toBe(copy.uploadBlocked.noFile);
    expect(loungeBlockedText("badType")).toBe(copy.uploadBlocked.badType);
    expect(loungeBlockedText("full")).toBe(copy.uploadBlocked.full);
    expect(loungeBlockedText("queueFull")).toBe(copy.uploadBlocked.queueFull);
    expect(loungeBlockedText("title")).toBe(musicCopy.upload.blocked.title);
    expect(loungeBlockedText("licence")).toBe(musicCopy.upload.blocked.licence);
    expect(loungeBlockedText("tooLarge")).toBe(musicCopy.upload.blocked.tooLarge);
  });
  it('quotaText: "Used 12.3 MB of 100 MB", 0 bytes reads "Used 0.0 MB of 100 MB", over the limit is shown as is', () => {
    const limitBytes = 100 * MB;
    expect(loungeQuotaText({ usedBytes: Math.round(12.3 * MB), limitBytes })).toBe(
      "Used 12.3 MB of 100 MB",
    );
    expect(loungeQuotaText({ usedBytes: 0, limitBytes })).toBe("Used 0.0 MB of 100 MB");
    expect(loungeQuotaText({ usedBytes: 120 * MB, limitBytes })).toBe("Used 120.0 MB of 100 MB");
  });
  it('quotaText with the member limit reads "of 500 MB" (D206)', () => {
    expect(loungeQuotaText({ usedBytes: 0, limitBytes: MUSIC_LIMITS.memberBytes })).toBe(
      "Used 0.0 MB of 500 MB",
    );
  });
  it("message: every member-upload code reads as lounge copy, never the raw code", () => {
    const codes = [
      "not_found",
      "invalid_request",
      "not_checked_in",
      "not_checked_in_here",
      "not_allowed",
      "not_a_lounge",
      "queue_limit",
      "queue_full",
      "licence_not_confirmed",
      "invalid_option",
      "audio_invalid",
      "audio_too_large",
      "audio_too_long",
      "library_full",
      "member_quota",
      "drive_error",
      "unavailable",
      "internal",
      "something_new",
    ];
    for (const code of codes) {
      const text = loungeUploadMessage(code);
      expect(text.length).toBeGreaterThan(10);
      expect(text).not.toContain(code);
    }
    expect(loungeUploadMessage("something_new")).toBe(apiCopy.errors.internal);
    expect(loungeUploadMessage("member_quota")).toBe(apiCopy.errors.member_quota);
  });
  it("message: not_allowed, audio_invalid and library_full use the lounge wording", () => {
    for (const code of ["not_allowed", "audio_invalid", "library_full"]) {
      expect(loungeUploadMessage(code)).toBe(copy.uploadErrors[code]);
      expect(loungeUploadMessage(code)).not.toBe(musicCopy.errors[code]);
    }
  });
});

describe("loungeUploadEffects", () => {
  const fail = (code: string) => loungeUploadEffects({ ok: false, code });
  it("effects: saved reloads the library, refreshes and names the track", () => {
    const e = loungeUploadEffects({
      ok: true,
      value: { track: { id: "t", title: "Bài ca không quên" } as never, state: null },
    });
    expect(e).toMatchObject({
      saved: { title: "Bài ca không quên" },
      error: null,
      reloadLibrary: true,
      refresh: true,
      refreshPresence: false,
    });
  });
  it("effects: cancelled, unavailable, internal and drive_error reload the library and refresh", () => {
    for (const code of ["cancelled", "unavailable", "internal", "drive_error"]) {
      expect(fail(code)).toMatchObject({ saved: null, reloadLibrary: true, refresh: true });
    }
    expect(fail("cancelled")).toMatchObject({ cancelled: true, error: null });
    expect(fail("unavailable").error).toBe(loungeUploadMessage("unavailable"));
  });
  it("effects: not_checked_in* refresh presence and state; member_quota and library_full reload the library; queue_full/queue_limit/not_a_lounge refresh the state", () => {
    for (const code of ["not_checked_in", "not_checked_in_here"]) {
      expect(fail(code)).toMatchObject({
        refreshPresence: true,
        refresh: true,
        reloadLibrary: false,
      });
    }
    for (const code of ["member_quota", "library_full"]) {
      expect(fail(code)).toMatchObject({
        reloadLibrary: true,
        refresh: true,
        refreshPresence: false,
      });
    }
    for (const code of ["queue_full", "queue_limit", "not_a_lounge"]) {
      expect(fail(code)).toMatchObject({
        refresh: true,
        reloadLibrary: false,
        refreshPresence: false,
      });
    }
    for (const code of [
      "licence_not_confirmed",
      "invalid_option",
      "audio_invalid",
      "audio_too_long",
    ]) {
      expect(fail(code)).toMatchObject({ refresh: false, reloadLibrary: false });
    }
  });
  it("effects: reloadCost after success, cost refusals and unknown outcomes only; the cost refusals refresh the state", () => {
    const ok = loungeUploadEffects({
      ok: true,
      value: { track: { id: "t", title: "T" } as never, state: null },
    });
    expect(ok.reloadCost).toBe(true);
    for (const code of [
      "price_changed",
      "not_enough_points",
      "cancelled",
      "unavailable",
      "internal",
      "drive_error",
    ]) {
      expect(fail(code).reloadCost).toBe(true);
    }
    for (const code of ["price_changed", "not_enough_points"]) {
      expect(fail(code)).toMatchObject({ refresh: true, saved: null });
      expect(fail(code).error).toBe(copy.uploadErrors[code]);
    }
    for (const code of ["audio_invalid", "licence_not_confirmed", "queue_full"]) {
      expect(fail(code).reloadCost).toBe(false);
    }
  });
});
