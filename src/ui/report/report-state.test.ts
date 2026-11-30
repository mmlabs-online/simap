import { describe, expect, it } from "vitest";
import { buildTechDetails } from "@/lib/report/tech-details";
import type { ReportBody } from "@/lib/report/contract";
import type { ReportErrorKind } from "@/lib/report/errors";
import { INITIAL_FORM, submitReport, type ReportForm } from "./report-state";
import type { CreateResult } from "./reportClient";

const tech = buildTechDetails({
  pathname: "/rooms",
  appVersion: "v1",
  userAgent: "UA",
  viewport: { width: 390, height: 844 },
  openedAt: new Date("2026-11-30T03:00:00Z"),
  tier: "user",
});
const form: ReportForm = { ...INITIAL_FORM, summary: "Map fails", details: "d" };

function run(f: ReportForm, result: CreateResult) {
  const bodies: ReportBody[] = [];
  const create = async (b: ReportBody) => {
    bodies.push(b);
    return result;
  };
  return { bodies, promise: submitReport({ form: f, tech, accountId: "acc", create }) };
}

describe("submitReport", () => {
  it("invalid form → editing with field errors, create not called", async () => {
    const r = run({ ...form, summary: " " }, { ok: true, created: { id: null, reference: null } });
    expect(await r.promise).toEqual({
      name: "editing",
      fieldErrors: { summary: "summary_required" },
    });
    expect(r.bodies).toHaveLength(0);
  });
  it("create called once with the built body; success → sent with reference", async () => {
    const r = run(form, { ok: true, created: { id: "i1", reference: "BR-9" } });
    expect(await r.promise).toEqual({ name: "sent", reference: "BR-9" });
    expect(r.bodies).toHaveLength(1);
    expect(r.bodies[0]).toMatchObject({ summary: "Map fails", type: "broken", account_id: "acc" });
    const id = run(form, { ok: true, created: { id: "i1", reference: null } });
    expect(await id.promise).toEqual({ name: "sent", reference: "i1" });
    const none = run(form, { ok: true, created: { id: null, reference: null } });
    expect(await none.promise).toEqual({ name: "sent", reference: null });
  });
  it("each failure kind → editing with that error and the form values unchanged", async () => {
    const kinds: ReportErrorKind[] = [
      "session",
      "forbidden",
      "invalid",
      "rate_limited",
      "network",
      "unknown",
    ];
    for (const kind of kinds) {
      const copy = { ...form };
      const r = run(copy, { ok: false, error: { kind } });
      expect(await r.promise).toEqual({ name: "editing", error: { kind } });
      expect(copy).toEqual(form);
    }
  });
  it("includeTech false → body has no context", async () => {
    const off = run(
      { ...form, includeTech: false },
      { ok: true, created: { id: null, reference: null } },
    );
    await off.promise;
    expect("context" in off.bodies[0]).toBe(false);
    const on = run(form, { ok: true, created: { id: null, reference: null } });
    await on.promise;
    expect(on.bodies[0].context?.page_path).toBe("/rooms");
  });
});
