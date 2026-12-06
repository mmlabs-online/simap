import { describe, expect, it, vi } from "vitest";
import { ApiAccessError } from "@/lib/api/fetch";
import { createBulkApi } from "./bulk-api";

const report = { action: "delete", requested: 1, done: [{ id: "a" }], skipped: [] };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("createBulkApi", () => {
  it("assign/takeBack/remove POST JSON {ids,...} to the bulk routes", async () => {
    const f = vi.fn(async () => json(report));
    const api = createBulkApi(f as never);
    await api.assign({ ids: ["a"], memberId: "m", note: null, expiresOn: null });
    await api.takeBack(["a"]);
    await api.remove(["a"]);
    const calls = f.mock.calls as unknown as [string, RequestInit][];
    expect(calls.map((c) => c[0])).toEqual([
      "/api/devices/bulk/assign",
      "/api/devices/bulk/take-back",
      "/api/devices/bulk/delete",
    ]);
    expect(calls.map((c) => c[1].method)).toEqual(["POST", "POST", "POST"]);
    expect(JSON.parse(calls[0]![1].body as string)).toEqual({
      ids: ["a"],
      memberId: "m",
      note: null,
      expiresOn: null,
    });
    expect(JSON.parse(calls[1]![1].body as string)).toEqual({ ids: ["a"] });
  });

  it("a 200 report passes the guard; a malformed body is internal", async () => {
    expect(await createBulkApi((async () => json(report)) as never).remove(["a"])).toEqual({
      ok: true,
      value: report,
    });
    expect(await createBulkApi((async () => json({ x: 1 })) as never).remove(["a"])).toEqual({
      ok: false,
      code: "internal",
    });
  });

  it("non-ok gives error.code; fetch throw gives unavailable; signed_out gives unauthenticated", async () => {
    const r1 = await createBulkApi((async () =>
      json({ error: { code: "not_allowed" } }, 422)) as never).remove(["a"]);
    expect(r1).toEqual({ ok: false, code: "not_allowed" });
    const r2 = await createBulkApi((async () => {
      throw new Error("x");
    }) as never).remove(["a"]);
    expect(r2).toEqual({ ok: false, code: "unavailable" });
    const r3 = await createBulkApi((async () => {
      throw new ApiAccessError("signed_out");
    }) as never).remove(["a"]);
    expect(r3).toEqual({ ok: false, code: "unauthenticated" });
  });

  it("exportCsv returns blob, filename and skipped count (missing or junk gives 0)", async () => {
    const mk = (skipped: string | null) =>
      createBulkApi(
        (async () =>
          new Response("a,b", {
            headers: {
              "content-disposition": 'attachment; filename="simap-devices-1.csv"',
              ...(skipped === null ? {} : { "x-export-skipped": skipped }),
            },
          })) as never,
      ).exportCsv(["a"]);
    const ok = await mk("2");
    expect(ok).toMatchObject({ ok: true, filename: "simap-devices-1.csv", skipped: 2 });
    expect(await mk(null)).toMatchObject({ skipped: 0 });
    expect(await mk("junk")).toMatchObject({ skipped: 0 });
  });
});

describe("holder bulk calls", () => {
  it("isBulkReport accepts return / transfer / place and still rejects an unknown action", async () => {
    for (const action of ["return", "transfer", "place"]) {
      const r = { ...report, action };
      expect(await createBulkApi((async () => json(r)) as never).remove(["a"])).toEqual({
        ok: true,
        value: r,
      });
    }
    expect(
      await createBulkApi((async () => json({ ...report, action: "nope" })) as never).remove(["a"]),
    ).toEqual({ ok: false, code: "internal" });
  });

  it("mineReturn / mineTransfer / minePlace POST JSON to /api/devices/mine/bulk/{return,transfer,placement}", async () => {
    const f = vi.fn(async () => json(report));
    const api = createBulkApi(f as never);
    await api.mineReturn({ ids: ["a"], note: null });
    await api.mineTransfer({ ids: ["a"], toMemberId: "m", note: "n" });
    await api.minePlace({ ids: ["a"], seatId: "s", role: "primary" });
    await api.minePlace({ ids: ["a"], seatId: null, role: "primary" });
    const calls = f.mock.calls as unknown as [string, RequestInit][];
    expect(calls.map((c) => c[0])).toEqual([
      "/api/devices/mine/bulk/return",
      "/api/devices/mine/bulk/transfer",
      "/api/devices/mine/bulk/placement",
      "/api/devices/mine/bulk/placement",
    ]);
    const bodies = calls.map((c) => JSON.parse(c[1].body as string));
    expect(bodies[0]).toEqual({ ids: ["a"], note: null });
    expect(bodies[1]).toEqual({ ids: ["a"], toMemberId: "m", note: "n" });
    expect(bodies[2]).toEqual({ ids: ["a"], seatId: "s", role: "primary" });
    expect(bodies[3]).toEqual({ ids: ["a"], seatId: null });
  });
});
