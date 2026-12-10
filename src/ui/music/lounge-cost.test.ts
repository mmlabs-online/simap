import { describe, expect, it } from "vitest";
import type { PointsBalanceDto, PointsPublicSettings } from "@/lib/points/history";
import { musicCopy } from "../copy/music";
import {
  addPrice,
  costCheck,
  costFromSettings,
  costReason,
  costWithBalance,
  expectedPriceOf,
  loungeOutcome,
  requestIdFor,
  skipControl,
  skipPrice,
  uploadPrice,
  uploadRequestKey,
  type LoungeCost,
} from "./lounge-cost";
import { emptyUploadForm, pickFile } from "./music-state";

const copy = musicCopy.lounge;
const settings = (over: Partial<PointsPublicSettings> = {}) =>
  ({
    ok: true,
    value: { enabled: true, musicUploadPrice: 1, musicQueuePrice: 1, musicSkipPrice: 2, ...over },
  }) as { ok: true; value: PointsPublicSettings };
const balance = (spend: number) => ({ ok: true, value: { spend } as PointsBalanceDto }) as const;
const on = (spend: number | null, p = { upload: 1, queue: 1, skip: 2 }): LoungeCost => ({
  kind: "on",
  prices: p,
  spend,
  balance: spend === null ? "loading" : "ready",
});

describe("costFromSettings and costWithBalance", () => {
  it("off, failed and on with the three prices and the balance loading", () => {
    expect(costFromSettings(settings({ enabled: false }))).toEqual({ kind: "off" });
    expect(costFromSettings({ ok: false, code: "internal" })).toEqual({ kind: "failed" });
    expect(costFromSettings(settings())).toEqual(on(null));
  });
  it("the balance read: ready, failed, points_off", () => {
    expect(costWithBalance(on(null), balance(5))).toEqual({ cost: on(5), pointsOff: false });
    expect(costWithBalance(on(null), { ok: false, code: "internal" }).cost).toMatchObject({
      balance: "failed",
    });
    expect(costWithBalance(on(null), { ok: false, code: "points_off" })).toEqual({
      cost: { kind: "off" },
      pointsOff: true,
    });
    expect(costWithBalance({ kind: "off" }, balance(1)).cost).toEqual({ kind: "off" });
  });
});

describe("prices and checks", () => {
  it("upload is upload plus queue; expectedPriceOf is null unless on", () => {
    expect(uploadPrice({ upload: 1, queue: 1, skip: 0 })).toBe(2);
    expect(uploadPrice({ upload: 0, queue: 1, skip: 0 })).toBe(1);
    expect(uploadPrice({ upload: 0, queue: 0, skip: 0 })).toBe(0);
    expect(expectedPriceOf(on(5), addPrice)).toBe(1);
    expect(expectedPriceOf(on(5), skipPrice)).toBe(2);
    for (const k of ["off", "loading", "failed"] as const) {
      expect(expectedPriceOf({ kind: k }, addPrice)).toBeNull();
    }
  });
  it("costCheck: off ok; equal ok; one short; zero price needs no balance; unknown fails closed", () => {
    expect(costCheck({ kind: "off" }, addPrice)).toEqual({ ok: true });
    expect(costCheck(on(1), addPrice)).toEqual({ ok: true });
    expect(costCheck(on(0), addPrice)).toEqual({ ok: false, reason: "short", need: 1, spend: 0 });
    expect(costCheck(on(1), uploadPrice)).toMatchObject({ reason: "short", need: 1, spend: 1 });
    expect(costCheck(on(null, { upload: 0, queue: 0, skip: 0 }), addPrice)).toEqual({ ok: true });
    expect(costCheck(on(null), addPrice)).toEqual({ ok: false, reason: "loading" });
    expect(costCheck({ ...(on(1) as object), balance: "failed" } as LoungeCost, addPrice)).toEqual({
      ok: false,
      reason: "unavailable",
    });
    expect(costCheck({ kind: "loading" }, addPrice)).toEqual({ ok: false, reason: "loading" });
    expect(costCheck({ kind: "failed" }, addPrice)).toEqual({ ok: false, reason: "unavailable" });
  });
  it("costReason texts", () => {
    expect(costReason({ ok: true })).toBeNull();
    expect(costReason(costCheck(on(0), addPrice))).toBe(
      "You need 1 more cookie. You have 0 cookies.",
    );
    expect(costReason(costCheck(on(1), uploadPrice))).toContain("1 more cookie");
    expect(costReason({ ok: false, reason: "loading" })).toBe(copy.costLoading);
    expect(costReason({ ok: false, reason: "unavailable" })).toBe(copy.costFailed);
  });
});

describe("skipControl", () => {
  const title = "Song";
  it("own: Skip (free) while on, Skip otherwise, never a confirm", () => {
    expect(skipControl({ cost: on(5), own: true, title })).toMatchObject({
      text: "Skip (free)",
      priceShown: null,
      confirm: false,
      send: 2,
    });
    expect(skipControl({ cost: { kind: "off" }, own: true, title })?.text).toBe("Skip");
    expect(skipControl({ cost: { kind: "off" }, own: true, title })?.send).toBeNull();
    expect(skipControl({ cost: { kind: "loading" }, own: true, title })?.confirm).toBe(false);
  });
  it("another's: priced with a confirm, free at 0, hidden unless on", () => {
    expect(skipControl({ cost: on(5), own: false, title })).toEqual({
      text: "Skip · 2 cookies",
      priceShown: 2,
      aria: "Skip · 2 cookies, Song",
      confirm: true,
      send: 2,
    });
    expect(
      skipControl({ cost: on(5, { upload: 1, queue: 1, skip: 0 }), own: false, title }),
    ).toMatchObject({
      text: "Skip (free)",
      confirm: false,
      send: 0,
    });
    for (const k of ["off", "loading", "failed"] as const) {
      expect(skipControl({ cost: { kind: k }, own: false, title })).toBeNull();
    }
  });
});

describe("request ids", () => {
  it("loungeOutcome classifies by code", () => {
    expect(loungeOutcome({ ok: true })).toBe("success");
    for (const code of [
      "not_found",
      "not_allowed",
      "already_queued",
      "queue_full",
      "price_changed",
      "not_enough_points",
      "audio_invalid",
      "member_quota",
    ]) {
      expect(loungeOutcome({ ok: false, code })).toBe("refused");
    }
    for (const code of ["unavailable", "internal", "cancelled", "drive_error", "forbidden", "x"]) {
      expect(loungeOutcome({ ok: false, code })).toBe("unknown");
    }
  });
  it("requestIdFor keeps the id for the same key and mints for another", () => {
    let n = 0;
    const gen = () => `id-${++n}`;
    const a = requestIdFor(null, "k", gen);
    expect(requestIdFor(a, "k", gen)).toBe(a);
    expect(requestIdFor(a, "k2", gen).id).toBe("id-2");
  });
  it("uploadRequestKey differs by file object, title and artist, not licence", () => {
    const mk = () => new File([new Uint8Array(1)], "a.mp3");
    const f1 = pickFile(emptyUploadForm(), mk(), { mp3Only: true });
    const f2 = pickFile(emptyUploadForm(), mk(), { mp3Only: true });
    expect(uploadRequestKey(f1)).toBe(uploadRequestKey({ ...f1, licence: !f1.licence }));
    expect(uploadRequestKey(f1)).not.toBe(uploadRequestKey(f2));
    expect(uploadRequestKey(f1)).not.toBe(uploadRequestKey({ ...f1, title: "other" }));
    expect(uploadRequestKey(f1)).not.toBe(uploadRequestKey({ ...f1, artist: "x" }));
  });
});
