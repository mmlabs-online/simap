import { describe, expect, it } from "vitest";
import { validatePushSubscription, validatePushUnsubscribe } from "./push";

const P = "B".repeat(87);
const A = "a".repeat(22);
const sub = (
  endpoint: string,
  extra: Record<string, unknown> = {},
  keys = { p256dh: P, auth: A },
) => ({
  endpoint,
  keys,
  ...extra,
});

describe("validatePushSubscription", () => {
  it.each([
    "https://fcm.googleapis.com/fcm/send/abc",
    "https://updates.push.services.mozilla.com/wpush/v2/abc",
    "https://web.push.apple.com/abc",
    "https://wns2-xx.notify.windows.com/?token=abc",
    "https://fcm.googleapis.com:443/x",
  ])("accepts %s", (url) => {
    const r = validatePushSubscription(sub(url));
    expect(r.ok).toBe(true);
  });

  it.each([
    ["http://fcm.googleapis.com/x", "endpoint"],
    ["https://127.0.0.1/x", "host"],
    ["https://localhost/x", "host"],
    ["https://evil.com/x", "host"],
    ["https://fcm.googleapis.com.evil.com/x", "host"],
    ["https://notify.windows.com/x", "host"],
    ["https://user:pw@fcm.googleapis.com/x", "endpoint"],
    ["https://fcm.googleapis.com:8443/x", "endpoint"],
    [`https://fcm.googleapis.com/${"a".repeat(2048)}`, "endpoint"],
    ["not a url", "endpoint"],
  ])("refuses %s", (url, field) => {
    expect(validatePushSubscription(sub(url))).toEqual({ ok: false, field });
  });

  it.each([
    ["https://attacker.example;.notify.windows.com/x", "endpoint"],
    ["https://a*.notify.windows.com/x", "endpoint"],
    ["https://a!.notify.windows.com/x", "endpoint"],
    ["https://a$.notify.windows.com/x", "endpoint"],
    ["https://a&b.notify.windows.com/x", "endpoint"],
    ["https://a'.notify.windows.com/x", "endpoint"],
    ["https://a(.notify.windows.com/x", "endpoint"],
    ["https://a,b.notify.windows.com/x", "endpoint"],
    ["https://a=.notify.windows.com/x", "endpoint"],
    ["https://a~.notify.windows.com/x", "endpoint"],
    ["https://a\t.notify.windows.com/x", "endpoint"],
    ["https://a\\.notify.windows.com/x", "endpoint"],
    ["https://a%41.notify.windows.com/x", "endpoint"],
    ["https://fcm.googleapis.com@evil.com/x", "endpoint"],
    ["https://evil.com@fcm.googleapis.com/x", "endpoint"],
    [" https://fcm.googleapis.com/x", "endpoint"],
    ["https://fcm.googleapis.com/x ", "endpoint"],
    ["HTTPS://fcm.googleapis.com/x", "endpoint"],
    ["https:fcm.googleapis.com/x", "endpoint"],
    ["https:/\\fcm.googleapis.com/x", "endpoint"],
  ])("refuses a parser-mismatch endpoint %j", (url, field) => {
    expect(validatePushSubscription(sub(url))).toEqual({ ok: false, field });
  });

  it("stores the normalized href; accepts a mixed-case host", () => {
    const r = validatePushSubscription(sub("https://FCM.googleapis.com:443/a b?x=1"));
    expect(r).toMatchObject({
      ok: true,
      value: { endpoint: "https://fcm.googleapis.com/a%20b?x=1" },
    });
    const w = validatePushSubscription(sub("https://wns2-xx.notify.windows.com/?token=abc"));
    expect(w).toMatchObject({
      ok: true,
      value: { endpoint: "https://wns2-xx.notify.windows.com/?token=abc" },
    });
  });

  it("accepts padded and unpadded keys, refuses wrong ones", () => {
    const u = "https://fcm.googleapis.com/x";
    const r = validatePushSubscription(sub(u, {}, { p256dh: `${P}==`, auth: `${A}==` }));
    expect(r).toMatchObject({ ok: true, value: { p256dh: P, auth: A } });
    for (const keys of [
      { p256dh: P.slice(1), auth: A },
      { p256dh: P, auth: `${A}!` },
      { p256dh: `${P}+`, auth: A },
    ]) {
      expect(validatePushSubscription(sub(u, {}, keys))).toEqual({ ok: false, field: "keys" });
    }
  });

  it("cleans the user agent", () => {
    const u = "https://fcm.googleapis.com/x";
    const ua = (v: unknown) => {
      const r = validatePushSubscription(sub(u, { userAgent: v }));
      return r.ok ? r.value.userAgent : "bad";
    };
    expect(ua("  Chrome\u0000\n 120  ")).toBe("Chrome 120");
    expect(ua("é".repeat(200))).toHaveLength(120);
    expect(ua("   ")).toBeNull();
    expect(ua(5)).toBeNull();
    expect(ua(undefined)).toBeNull();
  });

  it("wrong shapes are body errors; extra fields are ignored", () => {
    for (const b of [
      null,
      [],
      "x",
      {},
      { endpoint: 1, keys: {} },
      { endpoint: "https://x", keys: null },
    ]) {
      expect(validatePushSubscription(b)).toEqual({ ok: false, field: "body" });
    }
    expect(
      validatePushSubscription(sub("https://fcm.googleapis.com/x", { expirationTime: null })).ok,
    ).toBe(true);
    expect(
      validatePushSubscription({
        endpoint: "https://fcm.googleapis.com/x",
        keys: { p256dh: 1, auth: A },
      }),
    ).toEqual({ ok: false, field: "body" });
  });
});

describe("validatePushUnsubscribe", () => {
  it("takes only the endpoint, no allow-list", () => {
    expect(validatePushUnsubscribe({ endpoint: "https://evil.com/x" })).toEqual({
      ok: true,
      value: "https://evil.com/x",
    });
    expect(validatePushUnsubscribe({ endpoint: "" }).ok).toBe(false);
    expect(validatePushUnsubscribe({ endpoint: "a".repeat(2049) }).ok).toBe(false);
    expect(validatePushUnsubscribe({}).ok).toBe(false);
    expect(validatePushUnsubscribe(null).ok).toBe(false);
  });
});
