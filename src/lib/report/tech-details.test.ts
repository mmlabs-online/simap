import { describe, expect, it } from "vitest";
import { REPORT_LIMITS } from "./contract";
import { buildTechDetails } from "./tech-details";

const base = {
  pathname: "/rooms",
  appVersion: "v1",
  userAgent: "UA",
  viewport: { width: 1280, height: 800 },
  openedAt: new Date("2026-11-30T03:00:00Z"),
  tier: "admin" as const,
};
const get = (lines: ReturnType<typeof buildTechDetails>, key: string) =>
  lines.find((l) => l.key === key)?.value;

describe("buildTechDetails", () => {
  it("lines in fixed order, time is UTC ISO with Z", () => {
    const lines = buildTechDetails(base);
    expect(lines.map((l) => l.key)).toEqual([
      "page_path",
      "app_version",
      "browser",
      "viewport",
      "occurred_at",
      "tier",
    ]);
    expect(get(lines, "viewport")).toBe("1280x800");
    expect(get(lines, "occurred_at")).toBe("2026-11-30T03:00:00.000Z");
    // A UTC+7 local time of the same instant gives the same string.
    const local = new Date("2026-11-30T10:00:00+07:00");
    expect(get(buildTechDetails({ ...base, openedAt: local }), "occurred_at")).toBe(
      "2026-11-30T03:00:00.000Z",
    );
  });
  it("pathname loses query and fragment (/accept-invitation?token=x#y → /accept-invitation)", () => {
    expect(
      get(buildTechDetails({ ...base, pathname: "/accept-invitation?token=x#y" }), "page_path"),
    ).toBe("/accept-invitation");
    expect(get(buildTechDetails({ ...base, pathname: "/a#frag" }), "page_path")).toBe("/a");
  });
  it("error code kept only when it matches the code pattern; absent → no line", () => {
    expect(get(buildTechDetails({ ...base, errorCode: "render_error" }), "error_code")).toBe(
      "render_error",
    );
    expect(get(buildTechDetails(base), "error_code")).toBeUndefined();
    for (const bad of ["Bad Code", "a@b.c", "", "x".repeat(65)]) {
      expect(get(buildTechDetails({ ...base, errorCode: bad }), "error_code")).toBeUndefined();
    }
  });
  it("long user agent is cut to contextValueMax", () => {
    const ua = "u".repeat(REPORT_LIMITS.contextValueMax + 50);
    expect(
      Array.from(get(buildTechDetails({ ...base, userAgent: ua }), "browser") ?? ""),
    ).toHaveLength(REPORT_LIMITS.contextValueMax);
  });
});
