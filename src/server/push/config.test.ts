import { describe, expect, it } from "vitest";
import { loadPushConfig, PushConfigError } from "./config";

const PUB = "B".repeat(87);
const PRIV = "c".repeat(43);
const SUB = "mailto:ops@example.com";
const ok = { VAPID_PUBLIC_KEY: PUB, VAPID_PRIVATE_KEY: PRIV, VAPID_SUBJECT: SUB };

describe("loadPushConfig", () => {
  it("all three unset or empty is off", () => {
    expect(loadPushConfig({})).toEqual({ mode: "off" });
    expect(
      loadPushConfig({ VAPID_PUBLIC_KEY: "", VAPID_PRIVATE_KEY: "", VAPID_SUBJECT: "" }),
    ).toEqual({ mode: "off" });
  });

  it("all set and valid is on", () => {
    expect(loadPushConfig(ok)).toEqual({
      mode: "on",
      publicKey: PUB,
      privateKey: PRIV,
      subject: SUB,
    });
    expect(loadPushConfig({ ...ok, VAPID_SUBJECT: "https://simap.example.com" }).mode).toBe("on");
  });

  it("partial config throws naming only missing variables", () => {
    let msg = "";
    try {
      loadPushConfig({ VAPID_PUBLIC_KEY: PUB });
    } catch (e) {
      expect(e).toBeInstanceOf(PushConfigError);
      msg = (e as Error).message;
    }
    expect(msg).toContain("VAPID_PRIVATE_KEY");
    expect(msg).toContain("VAPID_SUBJECT");
    expect(msg).not.toContain("VAPID_PUBLIC_KEY");
    expect(msg).not.toContain(PUB);
  });

  it("malformed values throw naming only the bad variable", () => {
    const run = (o: Record<string, string>) => {
      try {
        loadPushConfig({ ...ok, ...o });
      } catch (e) {
        return (e as Error).message;
      }
      return "";
    };
    const a = run({ VAPID_PUBLIC_KEY: "short" });
    expect(a).toContain("VAPID_PUBLIC_KEY");
    expect(a).not.toContain("VAPID_PRIVATE_KEY");
    expect(a).not.toContain("short");
    const b = run({ VAPID_PRIVATE_KEY: "d".repeat(44) });
    expect(b).toContain("VAPID_PRIVATE_KEY");
    expect(b).not.toContain("VAPID_SUBJECT");
    const c = run({ VAPID_SUBJECT: "http://nope.example" });
    expect(c).toContain("VAPID_SUBJECT");
    expect(c).not.toContain("VAPID_PUBLIC_KEY");
  });
});
