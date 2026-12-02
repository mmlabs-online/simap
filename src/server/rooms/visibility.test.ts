import { describe, expect, it, vi } from "vitest";
import type { OrgScope } from "@/server/http/org-scope";
import { COUNTED_ROOM_SQL, findVisibleRoom, visibleRoomSql } from "./visibility";

const scope = { orgId: "o1" } as unknown as OrgScope;

describe("visibleRoomSql", () => {
  it("filters disabled rooms for a user and nothing else, with the alias", () => {
    expect(visibleRoomSql("r", "user")).toBe("r.disabled_at is null");
    expect(visibleRoomSql("rooms", "user")).toBe("rooms.disabled_at is null");
    expect(visibleRoomSql("r", "manager")).toBe("true");
    expect(visibleRoomSql("r", "admin")).toBe("true");
  });
  it("COUNTED_ROOM_SQL always filters", () => {
    expect(COUNTED_ROOM_SQL("r")).toBe("r.disabled_at is null");
  });
});

describe("findVisibleRoom", () => {
  it("returns the room, org-scoped, with the tier filter", async () => {
    const query = vi.fn(async () => ({ rows: [{ id: "x", code: "R1", disabled: true }] }));
    expect(await findVisibleRoom({ query }, scope, "user", "x")).toEqual({
      id: "x",
      code: "R1",
      disabled: true,
    });
    const [text, values] = query.mock.calls[0] as unknown as [string, unknown[]];
    expect(text).toContain("r.disabled_at is null");
    expect(values).toEqual(["o1", "x"]);
  });
  it("returns null when nothing matches", async () => {
    expect(
      await findVisibleRoom({ query: async () => ({ rows: [] }) }, scope, "manager", "x"),
    ).toBeNull();
  });
});
