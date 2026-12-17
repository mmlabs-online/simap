import { describe, expect, it } from "vitest";
import {
  chunk,
  classifyGrantTarget,
  isGrantableMember,
  planBulkGrant,
  type GrantTargetMember,
} from "./bulk-grant";

const CALLER = "caller-sub";
const mem = (id: string, over: Partial<GrantTargetMember> = {}): GrantTargetMember => ({
  id,
  sub: `sub-${id}`,
  status: "active",
  left_org_at: null,
  removal_requested_at: null,
  ...over,
});

describe("classifyGrantTarget", () => {
  const k = (member: GrantTargetMember | null, prior: { actor: string } | null = null): string =>
    classifyGrantTarget({ member, callerSub: CALLER, prior });

  it("follows the single-grant order", () => {
    expect(k(null)).toBe("not_found");
    expect(k(mem("a", { sub: CALLER }))).toBe("self_grant");
    expect(k(mem("a", { sub: CALLER, status: "deactivated" }), { actor: CALLER })).toBe(
      "self_grant",
    );
    expect(k(mem("a"), { actor: CALLER })).toBe("replay");
    expect(k(mem("a"), { actor: "other" })).toBe("not_allowed");
    expect(k(mem("a", { status: "deactivated" }))).toBe("inactive");
    expect(k(mem("a", { left_org_at: new Date() }))).toBe("inactive");
    expect(k(mem("a", { removal_requested_at: new Date() }))).toBe("inactive");
    expect(k(mem("a", { status: "deactivated" }), { actor: CALLER })).toBe("replay");
    expect(k(mem("a"))).toBe("grant");
  });

  it("isGrantableMember", () => {
    expect(isGrantableMember(mem("a"))).toBe(true);
    expect(isGrantableMember(mem("a", { status: "deactivated" }))).toBe(false);
  });
});

describe("planBulkGrant ids mode", () => {
  it("reports each skip code in request order, dedupes and counts replays as granted", () => {
    const members = [
      mem("a"),
      mem("self", { sub: CALLER }),
      mem("off", { status: "deactivated" }),
      mem("other"),
      mem("rep"),
    ];
    const plan = planBulkGrant({
      ids: ["a", "self", "ghost", "off", "a", "other", "rep"],
      members,
      callerSub: CALLER,
      priors: new Map([
        ["other", { actor: "x" }],
        ["rep", { actor: CALLER }],
      ]),
    });
    expect(plan.toInsert).toEqual(["a"]);
    expect(plan.replayed).toBe(1);
    expect(plan.skipped).toEqual([
      { id: "self", code: "self_grant" },
      { id: "ghost", code: "not_found" },
      { id: "off", code: "inactive" },
      { id: "other", code: "not_allowed" },
    ]);
  });
});

describe("planBulkGrant all mode", () => {
  it("never reports the caller; an empty set is empty; a prior by another actor is not_allowed", () => {
    const empty = planBulkGrant({ ids: null, members: [], callerSub: CALLER, priors: new Map() });
    expect(empty).toEqual({ toInsert: [], replayed: 0, skipped: [] });
    const plan = planBulkGrant({
      ids: null,
      members: [mem("a"), mem("self", { sub: CALLER }), mem("b")],
      callerSub: CALLER,
      priors: new Map([["b", { actor: "x" }]]),
    });
    expect(plan).toEqual({
      toInsert: ["a"],
      replayed: 0,
      skipped: [{ id: "b", code: "not_allowed" }],
    });
  });
});

describe("chunk", () => {
  it.each([
    [0, 0],
    [1, 1],
    [500, 1],
    [501, 2],
    [1000, 2],
  ])("%i items of size 500 -> %i chunks", (n, chunks) => {
    const parts = chunk(
      Array.from({ length: n }, (_, i) => i),
      500,
    );
    expect(parts).toHaveLength(chunks);
    expect(parts.flat()).toHaveLength(n);
  });
});
