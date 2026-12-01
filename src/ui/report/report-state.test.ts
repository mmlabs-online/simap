import { describe, expect, it } from "vitest";
import { buildTechDetails } from "@/lib/report/tech-details";
import type { ReportBody } from "@/lib/report/contract";
import type { ReportErrorKind } from "@/lib/report/errors";
import { INITIAL_FORM, retryImages, submitReport, type ReportForm } from "./report-state";
import type { CreateResult, UploadResult } from "./reportClient";

const tech = buildTechDetails({
  pathname: "/rooms",
  appVersion: "v1",
  userAgent: "UA",
  viewport: { width: 390, height: 844 },
  openedAt: new Date("2026-11-30T03:00:00Z"),
  tier: "user",
});
const ORIGIN = "https://simap.example.invalid";
const form: ReportForm = { ...INITIAL_FORM, summary: "Map fails", details: "d" };

function run(f: ReportForm, result: CreateResult) {
  const bodies: ReportBody[] = [];
  const create = async (b: ReportBody) => {
    bodies.push(b);
    return result;
  };
  return {
    bodies,
    promise: submitReport({ form: f, tech, accountId: "acc", pageOrigin: ORIGIN, create }),
  };
}

describe("submitReport", () => {
  it("invalid form → editing with field errors, create not called", async () => {
    const r = run({ ...form, summary: " " }, { ok: true, created: { id: null } });
    expect(await r.promise).toEqual({
      name: "editing",
      fieldErrors: { summary: "summary_required" },
    });
    expect(r.bodies).toHaveLength(0);
  });
  it("create called once with the built body; success → sent with reference", async () => {
    const r = run(form, { ok: true, created: { id: "i1" } });
    expect(await r.promise).toEqual({ name: "sent", reference: "i1" });
    expect(r.bodies).toHaveLength(1);
    expect(r.bodies[0]).toMatchObject({ account_id: "acc" });
    expect(r.bodies[0].description).toContain("Map fails");
    const id = run(form, { ok: true, created: { id: "i1" } });
    expect(await id.promise).toEqual({ name: "sent", reference: "i1" });
    const none = run(form, { ok: true, created: { id: null } });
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
  it("no account id: no create call, editing with kind session", async () => {
    const bodies: ReportBody[] = [];
    const out = await submitReport({
      form,
      tech,
      accountId: null,
      pageOrigin: ORIGIN,
      create: async (b) => {
        bodies.push(b);
        return { ok: true, created: { id: "x" } };
      },
    });
    expect(out).toEqual({ name: "editing", error: { kind: "session" } });
    expect(bodies).toHaveLength(0);
  });
  it("includeTech false → body has only account_id and description", async () => {
    const off = run({ ...form, includeTech: false }, { ok: true, created: { id: null } });
    await off.promise;
    expect(Object.keys(off.bodies[0]).sort()).toEqual(["account_id", "description"]);
    const on = run(form, { ok: true, created: { id: null } });
    await on.promise;
    expect(on.bodies[0].page_url).toBe(`${ORIGIN}/rooms`);
  });
  describe("images", () => {
    const images = [0, 1].map((i) => ({
      key: `k${i}`,
      file: new File(["x"], `f${i}.png`, { type: "image/png" }),
    }));
    const created = { ok: true, created: { id: "r1" } } as const;
    const setup = (uploadResults: Record<string, UploadResult> = {}) => {
      const creates: ReportBody[] = [];
      const uploads: string[] = [];
      const create = async (b: ReportBody) => {
        creates.push(b);
        return created;
      };
      const upload = async (id: string, f: File): Promise<UploadResult> => {
        uploads.push(`${id}:${f.name}`);
        return uploadResults[f.name] ?? { ok: true };
      };
      return { creates, uploads, create, upload };
    };

    it("images are uploaded after create; all ok → sent", async () => {
      const t = setup();
      const out = await submitReport({
        form,
        tech,
        accountId: "acc",
        pageOrigin: ORIGIN,
        images,
        create: t.create,
        upload: t.upload,
      });
      expect(out).toEqual({ name: "sent", reference: "r1" });
      expect(t.creates).toHaveLength(1);
      expect(t.uploads).toEqual(["r1:f0.png", "r1:f1.png"]);
    });
    it("a failed image gives partial with the report id; retry uploads only it and never creates", async () => {
      const t = setup({ "f1.png": { ok: false, error: { kind: "unknown" } } });
      const out = await submitReport({
        form,
        tech,
        accountId: "acc",
        pageOrigin: ORIGIN,
        images,
        create: t.create,
        upload: t.upload,
      });
      expect(out).toMatchObject({ name: "partial", reportId: "r1", reference: "r1" });
      if (out.name !== "partial") throw new Error("expected partial");
      const retry = setup();
      const next = await retryImages(out, retry.upload);
      expect(next).toEqual({ name: "sent", reference: "r1" });
      expect(retry.uploads).toEqual(["r1:f1.png"]);
      expect(retry.creates).toHaveLength(0);
    });
    it("create failure uploads nothing and keeps files", async () => {
      const t = setup();
      const out = await submitReport({
        form,
        tech,
        accountId: "acc",
        pageOrigin: ORIGIN,
        images,
        create: async () => ({ ok: false, error: { kind: "network" } }),
        upload: t.upload,
      });
      expect(out).toEqual({ name: "editing", error: { kind: "network" } });
      expect(t.uploads).toHaveLength(0);
    });
    it("created without an id: partial with no report id, nothing uploaded", async () => {
      const t = setup();
      const out = await submitReport({
        form,
        tech,
        accountId: "acc",
        pageOrigin: ORIGIN,
        images,
        create: async () => ({ ok: true, created: { id: null } }),
        upload: t.upload,
      });
      expect(out).toMatchObject({ name: "partial", reportId: null });
      expect(t.uploads).toHaveLength(0);
    });
  });
});
