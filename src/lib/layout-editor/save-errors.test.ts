import { describe, expect, it } from "vitest";
import { saveErrorKind } from "./save-errors";

describe("saveErrorKind", () => {
  it("layout_stale and layout_seats_changed are conflict", () => {
    expect(saveErrorKind("layout_stale")).toBe("conflict");
    expect(saveErrorKind("layout_seats_changed")).toBe("conflict");
  });

  it("unauthenticated, forbidden, member_deactivated, org_required are access; not_found is gone", () => {
    for (const c of [
      "unauthenticated",
      "forbidden",
      "member_deactivated",
      "org_maintenance",
      "org_required",
    ]) {
      expect(saveErrorKind(c)).toBe("access");
    }
    expect(saveErrorKind("not_found")).toBe("gone");
  });

  it("rule codes and invalid_request are invalid; unavailable, internal and unknown codes are retry", () => {
    for (const c of [
      "layout_out_of_bounds",
      "layout_overlap",
      "layout_bad_rotation",
      "layout_unknown_sprite",
      "layout_fixture_on_desk",
      "layout_too_many_seats",
      "invalid_request",
    ]) {
      expect(saveErrorKind(c)).toBe("invalid");
    }
    for (const c of ["unavailable", "internal", "something_new"]) {
      expect(saveErrorKind(c)).toBe("retry");
    }
  });

  it("seat_not_empty is invalid; seats_unmatched is conflict", () => {
    expect(saveErrorKind("seat_not_empty")).toBe("invalid");
    expect(saveErrorKind("seats_unmatched")).toBe("conflict");
  });

  it("layout_item_hidden is invalid", () => {
    expect(saveErrorKind("layout_item_hidden")).toBe("invalid");
  });
});

describe("kiosk_limit", () => {
  it("kiosk_limit is invalid", () => {
    expect(saveErrorKind("kiosk_limit")).toBe("invalid");
  });
});

describe("arena_limit", () => {
  it("arena_limit is invalid", () => {
    expect(saveErrorKind("arena_limit")).toBe("invalid");
  });
});

describe("xidach_table_limit", () => {
  it("xidach_table_limit is invalid", () => {
    expect(saveErrorKind("xidach_table_limit")).toBe("invalid");
  });
});

describe("tug_machine_limit", () => {
  it("tug_machine_limit is invalid", () => {
    expect(saveErrorKind("tug_machine_limit")).toBe("invalid");
  });
});

describe("scene_limit", () => {
  it("scene_limit is invalid", () => {
    expect(saveErrorKind("scene_limit")).toBe("invalid");
  });
});

describe("jukebox_limit", () => {
  it("jukebox_limit is invalid", () => {
    expect(saveErrorKind("jukebox_limit")).toBe("invalid");
  });
});
