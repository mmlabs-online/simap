import { describe, expect, it, vi } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { ROOM_IMPORT_FILENAME } from "@/lib/rooms/import";
import { createRoomImportApi, isRoomImportReport } from "./room-import-api";

const report = { okToImport: true, rows: 2, errors: [], summary: { rooms: 2, seats: 9 } };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const api = (impl: () => Promise<Response>) => {
  const fetcher = vi.fn(impl) as unknown as ApiFetch & ReturnType<typeof vi.fn>;
  return { fetcher, api: createRoomImportApi(fetcher) };
};

describe("template", () => {
  it("GETs the template and reads the filename from Content-Disposition", async () => {
    const { fetcher, api: a } = api(
      async () =>
        new Response("a,b", {
          headers: { "content-disposition": 'attachment; filename="my-rooms.csv"' },
        }),
    );
    expect(await a.template()).toMatchObject({ ok: true, filename: "my-rooms.csv" });
    expect(fetcher).toHaveBeenCalledWith("/api/rooms/import/template", { method: "GET" });
  });
  it("falls back to the default filename; a refusal gives its code", async () => {
    expect(await api(async () => new Response("a,b")).api.template()).toMatchObject({
      ok: true,
      filename: ROOM_IMPORT_FILENAME,
    });
    expect(
      await api(async () => json({ error: { code: "not_allowed" } }, 422)).api.template(),
    ).toEqual({ ok: false, code: "not_allowed" });
  });
});

describe("dryRun and confirm", () => {
  it("POST the same File with content-type text/csv", async () => {
    const f = new File(["a"], "r.csv", { type: "application/vnd.ms-excel" });
    const d = api(async () => json(report));
    expect(await d.api.dryRun(f)).toEqual({ ok: true, value: report });
    expect(d.fetcher).toHaveBeenCalledWith("/api/rooms/import/dry-run", {
      method: "POST",
      headers: { "content-type": "text/csv" },
      body: f,
    });
    const c = api(async () => json(report, 201));
    expect(await c.api.confirm(f)).toEqual({ ok: true, value: report });
    expect(c.fetcher).toHaveBeenCalledWith("/api/rooms/import", {
      method: "POST",
      headers: { "content-type": "text/csv" },
      body: f,
    });
  });
  it("guards the report shape", () => {
    expect(isRoomImportReport(report)).toBe(true);
    expect(isRoomImportReport({ ...report, summary: { rooms: 2 } })).toBe(false);
    expect(isRoomImportReport({ ...report, errors: {} })).toBe(false);
    expect(isRoomImportReport(null)).toBe(false);
  });
  it("a malformed or non-JSON body is internal", async () => {
    const f = new File(["a"], "r.csv");
    expect(await api(async () => json({ ...report, summary: { rooms: 1 } })).api.dryRun(f)).toEqual(
      { ok: false, code: "internal" },
    );
    expect(await api(async () => new Response("nope")).api.confirm(f)).toEqual({
      ok: false,
      code: "internal",
    });
  });
  it("maps failures to codes and never throws", async () => {
    const f = new File(["a"], "r.csv");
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
  });
});
