import { describe, expect, it } from "vitest";
import { actionLabel } from "../copy/audit";
import {
  actorLabel,
  aiRunImageNote,
  canViewAudit,
  formatAuditTime,
  metaEntries,
  toApiFilter,
} from "./audit-state";

describe("audit-state", () => {
  it("canViewAudit: admin true; manager, user, null session false", () => {
    expect(canViewAudit("admin")).toBe(true);
    expect(canViewAudit("manager")).toBe(false);
    expect(canViewAudit("user")).toBe(false);
    expect(canViewAudit(null)).toBe(false);
  });
  it("toApiFilter: blank -> absent; days -> UTC instants; limit default", () => {
    expect(toApiFilter({ actor: "", entity: "", fromDay: "", toDay: "" })).toEqual({ limit: 50 });
    expect(
      toApiFilter({ actor: "a", entity: "room", fromDay: "2026-03-05", toDay: "2026-03-05" }),
    ).toEqual({
      actor: "a",
      entity: "room",
      from: "2026-03-04T17:00:00.000Z",
      to: "2026-03-05T17:00:00.000Z",
      limit: 50,
    });
    expect(toApiFilter({ actor: "", entity: "", fromDay: "2026-03-06", toDay: "2026-03-05" })).toBe(
      null,
    );
  });
  it("formatAuditTime: UTC instant shows Asia/Ho_Chi_Minh time", () => {
    expect(formatAuditTime("2026-03-05T17:30:00.123456Z")).toBe("06 Mar 2026, 00:30");
    expect(formatAuditTime("garbage")).toBe("garbage");
  });
  it("actorLabel: name as is; null -> 'Unknown member' + sub.slice(0,8)", () => {
    expect(actorLabel({ sub: "x", displayName: "Nguyễn Văn Á" })).toBe("Nguyễn Văn Á");
    expect(actorLabel({ sub: "12345678-aaaa", displayName: null })).toBe("Unknown member 12345678");
  });
  it("metaEntries: null -> []; object -> strings; nested stringified; long truncated", () => {
    expect(metaEntries(null)).toEqual([]);
    expect(metaEntries({ code: "A1", n: 2, o: { a: 1 } })).toEqual([
      ["code", "A1"],
      ["n", "2"],
      ["o", '{"a":1}'],
    ]);
    const long = metaEntries({ k: "x".repeat(200) })[0][1];
    expect(long.length).toBe(80);
    expect(long.endsWith("…")).toBe(true);
  });
  it("aiRunImageNote: only ai_layout runs with image:true get the label; metaEntries drops image for them", () => {
    const label = "with floor plan image";
    expect(aiRunImageNote("ai_layout.generated", { image: true })).toBe(label);
    expect(aiRunImageNote("ai_layout.refused", { image: true })).toBe(label);
    expect(aiRunImageNote("ai_layout.generated", {})).toBeNull();
    expect(aiRunImageNote("ai_layout.generated", { image: false })).toBeNull();
    expect(aiRunImageNote("ai_layout.generated", null)).toBeNull();
    expect(aiRunImageNote("room.update", { image: true })).toBeNull();
    expect(metaEntries({ step: "size", image: true }, "ai_layout.generated")).toEqual([
      ["step", "size"],
    ]);
    expect(metaEntries({ image: true }, "room.update")).toEqual([["image", "true"]]);
    expect(metaEntries({ image: true })).toEqual([["image", "true"]]);
  });
  it("actionLabel: room.create known; unknown 'seat.assign' -> raw string", () => {
    expect(actionLabel("room.create")).toBe("Created a room");
    expect(actionLabel("seat.assign")).toBe("seat.assign");
    expect(actionLabel("constructor")).toBe("constructor");
    expect(actionLabel("room.create", { source: "floor_plan" })).toBe("New room from floor plan");
    expect(actionLabel("room.create", null)).toBe("Created a room");
    expect(actionLabel("room.update", { source: "floor_plan" })).toBe("Updated a room");
  });
});

describe("audit chat mute rows (SIM-309.2)", () => {
  const ids = ["a", "b", "c"].map((c) => `${c.repeat(8)}-0000-4000-8000-000000000000`);
  const long = "Nguyễn Thị Phương Thảo Trần Hoàng Bảo Ngọc Quỳnh";
  const people = { [ids[0]!]: long, [ids[1]!]: long };
  const meta = {
    voteId: "v",
    startedBy: ids[0],
    voters: ids,
    endsAt: "2026-12-30T07:32:00.000Z",
  };

  it("names the starter and voters, never cut, and reads the end time", () => {
    expect(metaEntries(meta, "chat.mute", people)).toEqual([
      ["voteId", "v"],
      ["Started by", `${long} (${ids[0]!.slice(0, 8)})`],
      [
        "Agreed",
        `${long} (${ids[0]!.slice(0, 8)}), ${long} (${ids[1]!.slice(0, 8)}), Unknown member cccccccc`,
      ],
      ["Mute ends", "30 Dec 2026, 14:32"],
    ]);
  });
  it("names every decliner, never cut", () => {
    expect(metaEntries({ decliners: ids }, "chat.mute_vote.declined", people)).toEqual([
      [
        "Declined",
        `${long} (${ids[0]!.slice(0, 8)}), ${long} (${ids[1]!.slice(0, 8)}), Unknown member cccccccc`,
      ],
    ]);
  });
  it("an end row says when it would have ended", () => {
    expect(metaEntries({ endsAt: meta.endsAt }, "chat.mute.end")).toEqual([
      ["Would have ended", "30 Dec 2026, 14:32"],
    ]);
  });
  it("other actions are unchanged", () => {
    expect(metaEntries({ startedBy: "x" }, "room.update", people)).toEqual([["startedBy", "x"]]);
  });
});
