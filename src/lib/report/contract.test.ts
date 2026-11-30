import { describe, expect, it } from "vitest";
import { CONTEXT_KEYS, REPORT_LIMITS, readCreated, toRequestBody } from "./contract";
import { buildTechDetails } from "./tech-details";

const tech = buildTechDetails({
  pathname: "/rooms",
  appVersion: "v1.2.3",
  userAgent: "UA",
  viewport: { width: 390, height: 844 },
  openedAt: new Date("2026-11-30T10:00:00Z"),
  tier: "user",
  errorCode: "render_error",
});
const report = { summary: "S", details: "D", type: "broken" } as const;

describe("report contract", () => {
  it("toRequestBody uses the assumed field names and the type key", () => {
    const body = toRequestBody(report, null, null);
    expect(body).toEqual({ summary: "S", details: "D", type: "broken" });
    expect(REPORT_LIMITS.summaryMax).toBe(200);
  });
  it("omits context when technical details are off; includes every tech line when on", () => {
    expect("context" in toRequestBody(report, null, null)).toBe(false);
    const ctx = toRequestBody(report, tech, null).context ?? {};
    expect(Object.keys(ctx)).toEqual([...CONTEXT_KEYS]);
    expect(ctx.page_path).toBe("/rooms");
    expect(ctx.viewport).toBe("390x844");
  });
  it("adds account_id only when an account id is known", () => {
    expect(toRequestBody(report, null, "abc").account_id).toBe("abc");
    expect("account_id" in toRequestBody(report, null, null)).toBe(false);
  });
  it("body never carries a token, email, org, seat, device or member field", () => {
    const keys = Object.keys(toRequestBody(report, tech, "abc")).concat(
      Object.keys(toRequestBody(report, tech, "abc").context ?? {}),
    );
    for (const k of keys)
      expect(k).not.toMatch(/token|email|org|seat|device|member|authorization/i);
  });
  it("readCreated: reference preferred, else id, else nulls for an unreadable body", () => {
    expect(readCreated({ id: "u1", reference: "BR-1" })).toEqual({ id: "u1", reference: "BR-1" });
    expect(readCreated({ id: "u1" })).toEqual({ id: "u1", reference: null });
    expect(readCreated(null)).toEqual({ id: null, reference: null });
    expect(readCreated("x")).toEqual({ id: null, reference: null });
    expect(readCreated({ id: 5, reference: "" })).toEqual({ id: null, reference: null });
  });
});
