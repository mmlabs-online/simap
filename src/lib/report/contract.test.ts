import { describe, expect, it } from "vitest";
import {
  REPORT_LIMITS,
  REPORT_PATHS,
  buildDescription,
  readCreated,
  toRequestBody,
} from "./contract";
import { buildTechDetails, type TechLine } from "./tech-details";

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
const ACC = "7b0f6c1e-0000-4000-8000-000000000001";

describe("report contract", () => {
  it("regression BUG-009: body has exactly the org-admin-api keys and the attachment URL carries account_id", () => {
    const body = toRequestBody(report, tech, ACC, "https://simap.example.invalid") as Record<
      string,
      unknown
    >;
    const allowed = [
      "account_id",
      "description",
      "org_id",
      "page_url",
      "app_version",
      "user_agent",
    ];
    for (const k of Object.keys(body)) expect(allowed).toContain(k);
    expect(body.account_id).toBe(ACC);
    expect(typeof body.description).toBe("string");
    for (const k of ["summary", "details", "type", "context"]) expect(k in body).toBe(false);
    expect(REPORT_PATHS.attachment("r1", "A")).toMatch(/\?account_id=A$/);
  });
  const ORIGIN = "https://simap.example.invalid";
  const lines = (over: Partial<Record<TechLine["key"], string>>): TechLine[] =>
    tech.map((l) => ({ ...l, value: over[l.key] ?? l.value }));

  it("tech off: body has only account_id and description, no technical lines", () => {
    const body = toRequestBody(report, null, ACC, ORIGIN);
    expect(Object.keys(body).sort()).toEqual(["account_id", "description"]);
    expect(body.description).not.toContain("Technical details");
  });
  it("tech on: page_url = origin + path, app_version, user_agent; the rest folded into description", () => {
    const body = toRequestBody(report, tech, ACC, ORIGIN);
    expect(body.page_url).toBe(`${ORIGIN}/rooms`);
    expect(body.app_version).toBe("v1.2.3");
    expect(body.user_agent).toBe("UA");
    expect(body.description).toContain("viewport: 390x844");
    expect(body.description).toContain("occurred_at: 2026-11-30T10:00:00.000Z");
    expect(body.description).toContain("tier: user");
    expect(body.description).toContain("error_code: render_error");
    expect(body.description).not.toMatch(/page_path|app_version|browser/);
  });
  it("description layout; empty details leave no blank block; diacritics survive", () => {
    expect(buildDescription(report, tech)).toBe(
      [
        "[Something is broken] S",
        "D",
        "Technical details\nviewport: 390x844\noccurred_at: 2026-11-30T10:00:00.000Z\ntier: user\nerror_code: render_error",
      ].join("\n\n"),
    );
    expect(buildDescription({ ...report, details: "", type: "other" }, null)).toBe("[Other] S");
    expect(buildDescription({ ...report, summary: "Bản đồ lỗi" }, null)).toContain("Bản đồ lỗi");
  });
  it("description fits 5000 code points for the largest allowed form", () => {
    const big = buildTechDetails({
      pathname: "/x",
      appVersion: "v",
      userAgent: "U",
      viewport: { width: 99999, height: 99999 },
      openedAt: new Date("2026-11-30T10:00:00Z"),
      tier: "admin" as never,
      errorCode: "e".repeat(64),
    });
    const form = {
      summary: "😀".repeat(REPORT_LIMITS.summaryMax),
      details: "😀".repeat(REPORT_LIMITS.detailsMax),
      type: "looks_wrong",
    } as const;
    const d = toRequestBody(form, big, ACC, ORIGIN).description;
    expect(Array.from(d).length).toBeLessThanOrEqual(5000);
  });
  it("control characters never reach description; newline, return and tab are kept", () => {
    const d = buildDescription(
      { ...report, summary: "a\x00b\x1bc\x7fd\x85e\ud800f", details: "x\ny\rz\tw" },
      null,
    );
    expect(d).toBe("[Something is broken] abcdef\n\nx\ny\rz\tw");
  });
  it("optional fields are omitted when invalid, never sent", () => {
    const bad = toRequestBody(
      report,
      lines({ app_version: "é1", browser: "a\x01b" }),
      ACC,
      "ftp://x.example.invalid",
    );
    expect(Object.keys(bad).sort()).toEqual(["account_id", "description"]);
    const long = toRequestBody(report, lines({ app_version: "v".repeat(65) }), ACC, ORIGIN);
    expect("app_version" in long).toBe(false);
    const ua = toRequestBody(report, lines({ browser: "u".repeat(600) }), ACC, ORIGIN);
    expect(ua.user_agent).toHaveLength(512);
    const query = toRequestBody(report, lines({ page_path: "/a?x=1#h" }), ACC, ORIGIN);
    expect(query.page_url).toBe(`${ORIGIN}/a`);
  });
  it("readCreated reads id from the real 201 body", () => {
    expect(readCreated({ id: "u1", status: "open", created_at: "t" })).toEqual({ id: "u1" });
    expect(readCreated(null)).toEqual({ id: null });
    expect(readCreated({ id: 5 })).toEqual({ id: null });
  });
});
