import { describe, expect, it } from "vitest";
import type { BulkReport } from "@/lib/devices/bulk";
import type { DeviceDto } from "@/lib/devices/types";
import { exportNotice, settleBulk, skipReason } from "./bulk-result";

const dev = (id: string, name: string, inv: string) =>
  ({ id, name, inventoryNumber: inv }) as DeviceDto;
const before = [dev("a", "Máy in tầng 2", "INV-1"), dev("b", "Laptop", "INV-2")];
const report = (r: Partial<BulkReport>) => ({
  ok: true as const,
  value: { action: "take_back", requested: 2, done: [], skipped: [], ...r } as BulkReport,
});

describe("settleBulk", () => {
  it("all done: status tone, headline 'N of N', no rows", () => {
    const s = settleBulk("take_back", report({ done: [{ id: "a" }, { id: "b" }] }), before);
    expect(s).toMatchObject({ kind: "report", view: { tone: "status", skipped: [] } });
    if (s.kind === "report") expect(s.view.headline).toBe("Took back 2 of 2 devices.");
  });

  it("mixed: rows keep the report order with name and inventory number from the list before the action (incl. a Vietnamese name such as 'Máy in tầng 2')", () => {
    const s = settleBulk(
      "delete",
      report({
        action: "delete",
        done: [{ id: "b" }],
        skipped: [{ id: "a", code: "device_owned" }],
      }),
      before,
    );
    if (s.kind !== "report") throw new Error("report expected");
    expect(s.view.tone).toBe("status");
    expect(s.view.skipped).toEqual([
      {
        id: "a",
        name: "Máy in tầng 2",
        inventoryNumber: "INV-1",
        reason: "Assigned to a member. Take it back first.",
      },
    ]);
  });

  it("every skipped device done = 0 → error tone", () => {
    const s = settleBulk(
      "take_back",
      report({
        skipped: [
          { id: "a", code: "device_unowned" },
          { id: "b", code: "busy" },
        ],
      }),
      before,
    );
    if (s.kind !== "report") throw new Error("report expected");
    expect(s.view.tone).toBe("error");
    expect(s.view.skipped.map((r) => r.id)).toEqual(["a", "b"]);
  });

  it("a skipped id missing from the list → unknown-device name and a dash", () => {
    const s = settleBulk(
      "take_back",
      report({ skipped: [{ id: "x", code: "not_found" }] }),
      before,
    );
    if (s.kind !== "report") throw new Error("report expected");
    expect(s.view.skipped[0]).toMatchObject({ name: "Unknown device", inventoryNumber: "—" });
  });

  it("every known skip code has a reason for take_back and delete", () => {
    const codes = [
      "not_found",
      "device_owned",
      "device_unowned",
      "device_placed",
      "handoff_pending",
      "placement_changed",
      "member_not_assignable",
      "busy",
    ];
    for (const action of ["take_back", "delete"] as const) {
      for (const c of codes) {
        expect(skipReason(action, c)).not.toBe(skipReason(action, "zzz_unknown"));
      }
    }
    expect(skipReason("take_back", "device_unowned")).toBe("Already in the org inventory");
  });

  it("an unknown skip code gets the generic reason", () => {
    expect(skipReason("delete", "weird")).toBe("Skipped for another reason");
  });

  it("request error 422 (bulk_empty, bulk_too_many, not_allowed, invalid_request): message from apiErrorMessage, refresh false", () => {
    for (const code of ["bulk_empty", "bulk_too_many", "not_allowed", "invalid_request"]) {
      const s = settleBulk("delete", { ok: false, code }, before);
      expect(s).toMatchObject({ kind: "error", refresh: false });
      if (s.kind === "error") expect(s.message.length).toBeGreaterThan(0);
    }
  });

  it("unavailable or internal: generic message, refresh true", () => {
    for (const code of ["unavailable", "internal"]) {
      expect(settleBulk("delete", { ok: false, code }, before)).toMatchObject({
        kind: "error",
        refresh: true,
      });
    }
  });
});

describe("exportNotice", () => {
  it("0 skipped → saved text; N skipped → adds 'N not exported'", () => {
    expect(exportNotice(0).text).toBe("Exported the selected devices.");
    expect(exportNotice(3).text).toContain("3 devices not exported");
  });
});
