import { describe, expect, it, vi } from "vitest";
import type { MaintenanceResult } from "./maintenance-api";
import { runSave } from "./maintenance-state";

const ok = (value: boolean): MaintenanceResult => ({ ok: true, value });
const bad = (code: string): MaintenanceResult => ({ ok: false, code });

async function run(put: MaintenanceResult, got: MaintenanceResult = bad("unavailable")) {
  const get = vi.fn(async () => got);
  const out = await runSave({ enabled: true, put: async () => put, get });
  return { out, reads: get.mock.calls.length };
}

describe("runSave", () => {
  it("success needs no read", async () => {
    expect(await run(ok(true))).toEqual({ out: { status: "saved", enabled: true }, reads: 0 });
  });
  it("a definite refusal fails without a read", async () => {
    expect(await run(bad("forbidden"))).toEqual({
      out: { status: "failed", code: "forbidden" },
      reads: 0,
    });
  });
  it("after unavailable or internal, one read decides", async () => {
    for (const code of ["unavailable", "internal"]) {
      expect(await run(bad(code), ok(true))).toEqual({
        out: { status: "saved", enabled: true },
        reads: 1,
      });
      expect(await run(bad(code), ok(false))).toEqual({
        out: { status: "failed", code, enabled: false },
        reads: 1,
      });
      expect(await run(bad(code))).toEqual({ out: { status: "unconfirmed" }, reads: 1 });
    }
  });
});
