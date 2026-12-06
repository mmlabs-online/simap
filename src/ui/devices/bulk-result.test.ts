import { describe, expect, it } from "vitest";
import type { BulkReport } from "@/lib/devices/bulk";
import type { DeviceDto } from "@/lib/devices/types";
import { devicesCopy } from "../copy/devices";
import { bulkSummary, exportNotice, settleBulk, snapshotOf } from "./bulk-result";

const dev = (id: string, name: string, inv: string) =>
  ({ id, name, inventoryNumber: inv }) as DeviceDto;
const items = [dev("a", "Máy trạm", "INV-1"), dev("b", "Laptop", "INV-2")];
const snap = snapshotOf(items, new Set(["a", "b"]));
const report = (done: string[], skipped: [string, string][]): BulkReport => ({
  action: "assign",
  requested: done.length + skipped.length,
  done: done.map((id) => ({ id })),
  skipped: skipped.map(([id, code]) => ({ id, code })),
});

describe("bulkSummary", () => {
  it("joins skipped ids to the snapshot name and inventory number, in report order", () => {
    const s = bulkSummary(
      report(
        ["x"],
        [
          ["b", "device_owned"],
          ["a", "not_found"],
        ],
      ),
      snap,
    );
    expect(s.done).toBe(1);
    expect(s.skipped.map((r) => [r.name, r.inventoryNumber])).toEqual([
      ["Laptop", "INV-2"],
      ["Máy trạm", "INV-1"],
    ]);
  });

  it("unknown id falls back to the id and a dash", () => {
    const s = bulkSummary(report([], [["zz", "busy"]]), snap);
    expect(s.skipped[0]).toMatchObject({ name: "zz", inventoryNumber: "—" });
  });

  it("unknown skip code uses the generic reason", () => {
    const s = bulkSummary(report([], [["a", "weird"]]), snap);
    expect(s.skipped[0]!.reason).toBe(devicesCopy.bulk.reasonFallback);
  });

  it("each known code maps to its copy", () => {
    for (const code of [
      "not_found",
      "device_owned",
      "device_unowned",
      "device_placed",
      "handoff_pending",
      "placement_changed",
      "member_not_assignable",
      "busy",
      "not_allowed",
    ]) {
      const s = bulkSummary(report([], [["a", code]]), snap);
      expect(s.skipped[0]!.reason).toBe(devicesCopy.bulk.reasons[code]);
      expect(s.skipped[0]!.reason).not.toBe(devicesCopy.bulk.reasonFallback);
    }
  });

  it("Vietnamese names keep their diacritics", () => {
    expect(bulkSummary(report([], [["a", "busy"]]), snap).skipped[0]!.name).toBe("Máy trạm");
  });

  it("done 0 gives tone alert; otherwise status", () => {
    expect(bulkSummary(report([], [["a", "busy"]]), snap).tone).toBe("alert");
    expect(bulkSummary(report(["a"], []), snap).tone).toBe("status");
  });
});

describe("settleBulk", () => {
  const fail = (code: string) => settleBulk({ ok: false, code });
  it("request-level refusals are errors with written false", () => {
    for (const code of ["not_allowed", "invalid_request", "bulk_empty", "bulk_too_many"]) {
      expect(fail(code)).toMatchObject({ kind: "error", written: false });
    }
  });
  it("member_not_assignable reloads the members, written false", () => {
    expect(fail("member_not_assignable")).toMatchObject({ reloadMembers: true, written: false });
  });
  it("internal, unavailable and other codes are errors with written true", () => {
    for (const code of ["internal", "unavailable", "other"]) {
      expect(fail(code)).toMatchObject({ kind: "error", written: true, reloadMembers: false });
    }
  });
  it("a report passes through", () => {
    const r = report(["a"], []);
    expect(settleBulk({ ok: true, value: r })).toEqual({ kind: "report", report: r });
  });
});

describe("exportNotice", () => {
  it("skipped 0 gives the count line only; skipped > 0 adds the not-found line", () => {
    expect(exportNotice(3, 0)).toBe("Exported 3 devices.");
    expect(exportNotice(3, 1)).toBe("Exported 2 devices. 1 selected device no longer exists.");
  });
});

describe("holder reasons and refusals", () => {
  it("settleBulk: invalid_recipient, seat_not_yours, room_disabled, not_found are written false", () => {
    for (const code of ["invalid_recipient", "seat_not_yours", "room_disabled", "not_found"]) {
      expect(settleBulk({ ok: false, code })).toMatchObject({ kind: "error", written: false });
    }
  });
  it("bulkSummary uses a passed reasons map; a code missing from it uses the generic reason", () => {
    const r = report(
      [],
      [
        ["a", "x"],
        ["b", "y"],
      ],
    );
    const s = bulkSummary(r, snap, { x: "Custom." });
    expect(s.skipped.map((k) => k.reason)).toEqual(["Custom.", devicesCopy.bulk.reasonFallback]);
  });
});
