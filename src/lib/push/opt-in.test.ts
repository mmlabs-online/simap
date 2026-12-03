import { describe, expect, it } from "vitest";
import {
  base64UrlToUint8Array,
  iosNeedsHomeScreen,
  pushStatus,
  type PushEnv,
  type PushKeyState,
} from "./opt-in";

const env = (o: Partial<PushEnv> = {}): PushEnv => ({
  supported: true,
  iosTab: false,
  permission: "default",
  ...o,
});
const ready: PushKeyState = { state: "ready", publicKey: "k" };

describe("pushStatus", () => {
  it.each([
    ["env unknown", null, ready, false, "checking"],
    ["key loading", env(), { state: "loading" }, false, "checking"],
    ["subscription unknown", env(), ready, null, "checking"],
    [
      "ios tab wins over unsupported",
      env({ iosTab: true, supported: false }),
      ready,
      false,
      "ios_home_screen",
    ],
    ["unsupported", env({ supported: false }), ready, false, "unsupported"],
    ["server off", env(), { state: "disabled" }, false, "server_off"],
    ["key error", env(), { state: "error" }, false, "key_error"],
    ["denied", env({ permission: "denied" }), ready, false, "denied"],
    ["denied with a stale subscription", env({ permission: "denied" }), ready, true, "denied"],
    ["default", env(), ready, false, "off"],
    ["granted without a subscription", env({ permission: "granted" }), ready, false, "off"],
    ["on", env({ permission: "granted" }), ready, true, "on"],
  ] as const)("%s", (_n, e, key, subscribed, want) => {
    expect(pushStatus({ env: e, key, subscribed })).toBe(want);
  });
});

describe("iosNeedsHomeScreen", () => {
  const base = {
    userAgent: "Mozilla/5.0",
    platform: "Linux",
    maxTouchPoints: 0,
    standalone: false,
  };
  it("is true for an iPhone tab and an iPad desktop-UA tab", () => {
    expect(
      iosNeedsHomeScreen({ ...base, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)" }),
    ).toBe(true);
    expect(iosNeedsHomeScreen({ ...base, platform: "MacIntel", maxTouchPoints: 5 })).toBe(true);
  });
  it("is false in the Home Screen app, on a Mac and on Android", () => {
    const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)";
    expect(iosNeedsHomeScreen({ ...base, userAgent: iphone, standalone: true })).toBe(false);
    expect(iosNeedsHomeScreen({ ...base, platform: "MacIntel", maxTouchPoints: 0 })).toBe(false);
    expect(iosNeedsHomeScreen({ ...base, userAgent: "Mozilla/5.0 (Linux; Android 14)" })).toBe(
      false,
    );
  });
});

describe("base64UrlToUint8Array", () => {
  it("decodes a known vector without padding", () => {
    expect([...base64UrlToUint8Array("SGk")]).toEqual([72, 105]);
    expect([...base64UrlToUint8Array("SGVsbG8")]).toEqual([72, 101, 108, 108, 111]);
  });
  it("reads the - and _ alphabet", () => {
    expect([...base64UrlToUint8Array("-_-_")]).toEqual([251, 255, 191]);
  });
});
