import { describe, expect, it } from "vitest";
import { networkReportError, reportErrorFrom, uploadErrorFrom } from "./errors";

const body = (code: string) => ({ error: { code } });

describe("reportErrorFrom", () => {
  it("401 → session; 403 → forbidden / email_unverified / not_member by code; 422 → invalid; 429 → rate_limited with Retry-After seconds (header, capped; missing → undefined); 500 / unreadable → unknown", () => {
    expect(reportErrorFrom(401, null, null)).toEqual({ kind: "session" });
    expect(reportErrorFrom(403, null, body("email_unverified"))).toEqual({
      kind: "email_unverified",
    });
    expect(reportErrorFrom(403, null, body("not_member"))).toEqual({ kind: "not_member" });
    expect(reportErrorFrom(403, null, body("whatever"))).toEqual({ kind: "forbidden" });
    expect(reportErrorFrom(403, null, null)).toEqual({ kind: "forbidden" });
    expect(reportErrorFrom(422, null, body("validation_error"))).toEqual({ kind: "invalid" });
    const h = (v: string) => new Headers({ "Retry-After": v });
    expect(reportErrorFrom(429, h("120"), null)).toEqual({
      kind: "rate_limited",
      retryAfterSeconds: 120,
    });
    expect(reportErrorFrom(429, h("999999"), null).retryAfterSeconds).toBe(86400);
    expect(reportErrorFrom(429, h("soon"), null)).toEqual({ kind: "rate_limited" });
    expect(reportErrorFrom(429, null, null)).toEqual({ kind: "rate_limited" });
    expect(reportErrorFrom(500, null, null)).toEqual({ kind: "unknown" });
    expect(reportErrorFrom(502, null, "<html>")).toEqual({ kind: "unknown" });
    expect(networkReportError()).toEqual({ kind: "network" });
  });
  it("never returns server-provided message text", () => {
    const out = reportErrorFrom(403, null, { error: { code: "x", message: "secret text" } });
    expect(JSON.stringify(out)).not.toContain("secret");
  });
});

describe("uploadErrorFrom", () => {
  it("maps each status", () => {
    const h = (v: string) => new Headers({ "Retry-After": v });
    expect(uploadErrorFrom(401, null)).toEqual({ kind: "session" });
    expect(uploadErrorFrom(403, null)).toEqual({ kind: "forbidden" });
    for (const s of [404, 409, 410])
      expect(uploadErrorFrom(s, null)).toEqual({ kind: "window_closed" });
    expect(uploadErrorFrom(413, null)).toEqual({ kind: "too_large" });
    expect(uploadErrorFrom(415, null)).toEqual({ kind: "unsupported" });
    expect(uploadErrorFrom(422, null)).toEqual({ kind: "invalid" });
    expect(uploadErrorFrom(429, h("30"))).toEqual({ kind: "rate_limited", retryAfterSeconds: 30 });
    expect(uploadErrorFrom(429, null)).toEqual({ kind: "rate_limited" });
    expect(uploadErrorFrom(500, null)).toEqual({ kind: "unknown" });
  });
});
