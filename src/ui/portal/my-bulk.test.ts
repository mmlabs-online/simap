import { describe, expect, it } from "vitest";
import type { DeviceDto } from "@/lib/devices/types";
import type { SeatDto } from "@/lib/seats/types";
import { devicesCopy } from "../copy/devices";
import { portalCopy } from "../copy/portal";
import { snapshotOf } from "../devices/bulk-result";
import {
  afterBulk,
  autoBulkRole,
  keepRows,
  ownerIdOf,
  toBulkPlaceBody,
  toBulkReturnBody,
  toBulkTransferBody,
  toDeviceSelection,
  toggleAllRows,
  toggleId,
  visibleRows,
} from "./my-bulk";

const dev = (id: string, name = id, type = "PC", owner: DeviceDto["owner"] = null) =>
  ({ id, name, type, inventoryNumber: `INV-${id}`, mac: null, owner }) as DeviceDto;
const UUID = "0b9d3f1e-5c1a-4f3e-9a55-2d6f0c1a7b11";
const rows = [dev("a"), dev("b"), dev("c")];
const snap = snapshotOf(rows, new Set(["a", "b"]));
const report = (action: string, done: string[], skipped: [string, string][]) => ({
  ok: true as const,
  value: {
    action,
    requested: done.length + skipped.length,
    done: done.map((id) => ({ id })),
    skipped: skipped.map(([id, code]) => ({ id, code })),
  } as never,
});

describe("selection helpers", () => {
  it("toggleId adds and removes one id", () => {
    expect([...toggleId(new Set(["a"]), "b")]).toEqual(["a", "b"]);
    expect([...toggleId(new Set(["a", "b"]), "a")]).toEqual(["b"]);
  });
  it("toggleAllRows: none or some -> every filtered row (hidden loaded devices not added); all -> empty", () => {
    const shown = [rows[0]!, rows[1]!];
    expect([...toggleAllRows(new Set(), shown)]).toEqual(["a", "b"]);
    expect([...toggleAllRows(new Set(["a"]), shown)]).toEqual(["a", "b"]);
    expect(toggleAllRows(new Set(["a", "b"]), shown).size).toBe(0);
  });
  it("keepRows drops ids not in the rows", () => {
    expect([...keepRows(new Set(["a", "z"]), rows)]).toEqual(["a"]);
  });
  it("visibleRows matches the filter, a stale type key falls back to all types and 'máy' matches 'Máy trạm'", () => {
    const list = [dev("a", "Máy trạm", "PC"), dev("b", "Laptop", "Laptop")];
    expect(visibleRows(list, "máy", "").map((d) => d.id)).toEqual(["a"]);
    expect(visibleRows(list, "", "gone")).toHaveLength(2);
  });
  it("toDeviceSelection: header none/some/all; label 'Select all N shown' when truncated; disabled passes through", () => {
    const mk = (ids: string[], truncated = false, disabled = false) =>
      toDeviceSelection({ ids: new Set(ids), disabled, truncated, onChange() {} }, rows);
    expect(mk([]).header).toBe("none");
    expect(mk(["a"]).header).toBe("some");
    expect(mk(["a", "b", "c"]).header).toBe("all");
    expect(mk([], true).selectAllLabel).toBe(devicesCopy.bulk.selectAll(3, true));
    expect(mk([], false, true).disabled).toBe(true);
  });
  it("ownerIdOf returns the owner id of a selected device; null when none has an owner", () => {
    const list = [dev("a"), dev("b", "b", "PC", { id: "me", displayName: "Me" })];
    expect(ownerIdOf(list, new Set(["a", "b"]))).toBe("me");
    expect(ownerIdOf(list, new Set(["a"]))).toBeNull();
  });
});

describe("bodies", () => {
  it("toBulkReturnBody: blank note -> null, 501 chars invalid", () => {
    expect(toBulkReturnBody("  ")).toEqual({ kind: "ok", note: null });
    expect(toBulkReturnBody("x".repeat(501))).toEqual({
      kind: "invalid",
      message: devicesCopy.assign.errors.noteInvalid,
    });
  });
  it("toBulkTransferBody: no recipient -> invalid; recipient + note -> body", () => {
    expect(toBulkTransferBody("", null).kind).toBe("invalid");
    expect(toBulkTransferBody(" hi ", UUID)).toEqual({ kind: "ok", toMemberId: UUID, note: "hi" });
  });
  it("toBulkPlaceBody: none -> invalid; inventory -> no role; seat -> automatic role", () => {
    const free = { id: "s", devices: [] } as unknown as SeatDto;
    expect(toBulkPlaceBody(undefined, [free], ["a"])).toEqual({
      kind: "invalid",
      message: portalCopy.devices.bulk.pickTarget,
    });
    expect(toBulkPlaceBody(null, [free], ["a"])).toEqual({ kind: "ok", seatId: null });
    expect(toBulkPlaceBody("s", [free], ["a"])).toEqual({
      kind: "ok",
      seatId: "s",
      role: "primary",
    });
    expect(toBulkPlaceBody("s", [free], ["a", "b"])).toEqual({
      kind: "ok",
      seatId: "s",
      role: "secondary",
    });
  });
  it("autoBulkRole: one device on a seat without a primary is primary; else secondary or its own role", () => {
    const seatWith = (devices: { id: string; role: string }[]) =>
      ({ id: "s", devices }) as unknown as SeatDto;
    expect(autoBulkRole(seatWith([]), ["a"])).toBe("primary");
    expect(autoBulkRole(seatWith([]), ["a", "b"])).toBe("secondary");
    expect(autoBulkRole(seatWith([{ id: "x", role: "primary" }]), ["a"])).toBe("secondary");
    expect(autoBulkRole(seatWith([{ id: "a", role: "secondary" }]), ["a"])).toBe("secondary");
    expect(autoBulkRole(seatWith([{ id: "a", role: "primary" }]), ["a"])).toBe("primary");
  });
});

describe("afterBulk", () => {
  it("a report becomes a summary with holder reasons and tone", () => {
    const r = afterBulk(
      report(
        "return",
        ["a"],
        [
          ["b", "handoff_pending"],
          ["c", "not_found"],
        ],
      ),
      snap,
      "return",
    );
    expect(r.kind).toBe("report");
    if (r.kind !== "report") return;
    expect(r.summary.done).toBe(1);
    expect(r.summary.tone).toBe("status");
    expect(r.summary.skipped.map((s) => s.reason)).toEqual([
      "Has a pending transfer, return or extension.",
      "No longer one of your devices.",
    ]);
    const seat = afterBulk(report("place", [], [["a", "seat_has_primary"]]), snap, "place");
    if (seat.kind === "report") {
      expect(seat.summary.skipped[0]!.reason).toBe("The seat already has a primary device.");
      expect(seat.summary.tone).toBe("alert");
    }
  });
  it("written false: message only, no refresh; written true: message + retrySafe and refresh", () => {
    expect(afterBulk({ ok: false, code: "bulk_too_many" }, snap, "return")).toMatchObject({
      kind: "error",
      refresh: false,
    });
    const w = afterBulk({ ok: false, code: "internal" }, snap, "return");
    expect(w).toMatchObject({ kind: "error", refresh: true });
    if (w.kind === "error") expect(w.message).toContain(devicesCopy.bulk.retrySafe);
  });
  it("member_not_assignable reloads members; place seat refusals reload seats, not_found shows the seat-stale message", () => {
    expect(afterBulk({ ok: false, code: "member_not_assignable" }, snap, "transfer")).toMatchObject(
      {
        reloadMembers: true,
        reloadSeats: false,
      },
    );
    for (const code of ["seat_not_yours", "room_disabled", "not_found"]) {
      expect(afterBulk({ ok: false, code }, snap, "place")).toMatchObject({ reloadSeats: true });
    }
    expect(afterBulk({ ok: false, code: "not_found" }, snap, "place")).toMatchObject({
      message: portalCopy.devices.bulk.seatStale,
    });
    expect(afterBulk({ ok: false, code: "not_found" }, snap, "return")).toMatchObject({
      reloadSeats: false,
    });
  });
});
