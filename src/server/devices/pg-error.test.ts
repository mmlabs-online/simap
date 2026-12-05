import { describe, expect, it } from "vitest";
import { deviceConflict, txTimeout } from "./pg-error";

const pgErr = (code: string, constraint: string) =>
  Object.assign(new Error("x"), { code, constraint });

describe("deviceConflict", () => {
  it("maps the one-primary index and the owner trigger; ignores other codes and constraints", () => {
    expect(deviceConflict(pgErr("23505", "devices_one_primary_per_seat"))).toBe("seat_has_primary");
    expect(deviceConflict(pgErr("23514", "devices_primary_owner_is_occupant"))).toBe(
      "owner_not_occupant",
    );
    expect(deviceConflict(pgErr("23505", "devices_org_inventory_number_key"))).toBe(
      "inventory_number_taken",
    );
    expect(deviceConflict(pgErr("23505", "devices_org_mac_key"))).toBe("mac_taken");
    expect(deviceConflict(pgErr("23505", "devices_org_serial_key"))).toBe("serial_taken");
    expect(deviceConflict(pgErr("23514", "devices_org_serial_key"))).toBeNull();
    expect(deviceConflict(pgErr("23514", "devices_unowned_not_placed_check"))).toBe(
      "device_unowned",
    );
    expect(deviceConflict(pgErr("23505", "device_handoffs_one_pending_idx"))).toBe(
      "handoff_pending",
    );
    expect(deviceConflict(pgErr("23514", "device_handoffs_one_pending_idx"))).toBeNull();
    expect(deviceConflict(pgErr("23514", "devices_serial_check"))).toBeNull();
    expect(deviceConflict(pgErr("23505", "devices_pkey"))).toBeNull();
    expect(deviceConflict(pgErr("23514", "devices_org_mac_key"))).toBeNull();
    expect(deviceConflict(pgErr("23514", "devices_role_check"))).toBeNull();
    expect(deviceConflict(pgErr("23503", "devices_seat_fkey"))).toBeNull();
    expect(deviceConflict(new Error("boom"))).toBeNull();
    expect(deviceConflict(null)).toBeNull();
  });
});

describe("txTimeout", () => {
  it("maps 55P03 to lock and 57014 to statement; other codes and non-objects to null", () => {
    expect(txTimeout(pgErr("55P03", "x"))).toBe("lock");
    expect(txTimeout(pgErr("57014", "x"))).toBe("statement");
    expect(txTimeout(pgErr("23505", "x"))).toBeNull();
    expect(txTimeout(null)).toBeNull();
    expect(txTimeout("55P03")).toBeNull();
  });
});
