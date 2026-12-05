import { describe, expect, it, vi } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { DEVICE_IMPORT_FILENAME } from "@/lib/devices/import";
import { createDeviceImportApi } from "./device-import-api";

const report = {
  okToImport: true,
  rows: 1,
  errors: [],
  warnings: [],
  summary: { create: 1, assign: 0, inventory: 1 },
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const api = (impl: () => Promise<Response>) => {
  const fetcher = vi.fn(impl) as unknown as ApiFetch & ReturnType<typeof vi.fn>;
  return { fetcher, api: createDeviceImportApi(fetcher) };
};

describe("template", () => {
  it("GETs the template and reads the filename from Content-Disposition", async () => {
    const { fetcher, api: a } = api(
      async () =>
        new Response("a,b", {
          headers: { "content-disposition": 'attachment; filename="my-template.csv"' },
        }),
    );
    const res = await a.template();
    expect(fetcher).toHaveBeenCalledWith("/api/devices/import/template", { method: "GET" });
    expect(res).toMatchObject({ ok: true, filename: "my-template.csv" });
  });
  it("falls back to the default filename", async () => {
    const { api: a } = api(async () => new Response("a,b"));
    expect(await a.template()).toMatchObject({ ok: true, filename: DEVICE_IMPORT_FILENAME });
  });
});

describe("dryRun and confirm", () => {
  it("POST text/csv with the File itself as body, whatever file.type says", async () => {
    for (const type of ["application/vnd.ms-excel", ""]) {
      const f = new File(["a"], "d.csv", { type });
      const { fetcher, api: a } = api(async () => json(report));
      expect(await a.dryRun(f)).toEqual({ ok: true, value: report });
      expect(fetcher).toHaveBeenCalledWith("/api/devices/import/dry-run", {
        method: "POST",
        headers: { "content-type": "text/csv" },
        body: f,
      });
    }
    const f = new File(["a"], "d.csv");
    const { fetcher } = api(async () => json(report, 201));
    const a = createDeviceImportApi(fetcher);
    expect(await a.confirm(f)).toEqual({ ok: true, value: report });
    expect(fetcher).toHaveBeenCalledWith("/api/devices/import", {
      method: "POST",
      headers: { "content-type": "text/csv" },
      body: f,
    });
  });
  it("confirm accepts 201; a malformed report is internal", async () => {
    const f = new File(["a"], "d.csv");
    expect(await api(async () => json(report, 201)).api.confirm(f)).toMatchObject({ ok: true });
    const bad = [
      { ...report, errors: undefined },
      { ...report, summary: { create: "1", assign: 0, inventory: 0 } },
      null,
    ];
    for (const b of bad) {
      expect(await api(async () => json(b)).api.dryRun(f)).toEqual({
        ok: false,
        code: "internal",
      });
    }
  });
  it("maps failures to codes and never throws", async () => {
    const f = new File(["a"], "d.csv");
    expect(
      await api(async () => json({ error: { code: "import_bad_header" } }, 422)).api.dryRun(f),
    ).toEqual({ ok: false, code: "import_bad_header" });
    expect(
      await api(async () => {
        throw new ApiAccessError("signed_out");
      }).api.dryRun(f),
    ).toEqual({ ok: false, code: "unauthenticated" });
    expect(
      await api(async () => {
        throw new Error("offline");
      }).api.confirm(f),
    ).toEqual({ ok: false, code: "unavailable" });
    expect(await api(async () => new Response("x", { status: 500 })).api.template()).toEqual({
      ok: false,
      code: "internal",
    });
  });
});
