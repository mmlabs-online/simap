import { describe, expect, it, vi } from "vitest";
import type { OrgScope } from "@/server/http/org-scope";
import { buyTickets, conflictKind } from "./buy";

describe("conflictKind", () => {
  it("maps the two ticket keys and nothing else", () => {
    const e = (code: string, constraint?: string) => ({ code, constraint });
    expect(conflictKind(e("23505", "lottery_tickets_org_member_request_number_key"))).toBe(
      "replay",
    );
    expect(conflictKind(e("23505", "lottery_tickets_org_draw_member_number_key"))).toBe(
      "number_taken",
    );
    expect(conflictKind(e("23505", "lottery_tickets_org_draw_member_digit_set_key"))).toBe(
      "number_taken",
    );
    expect(conflictKind(e("23505", "other_key"))).toBeNull();
    expect(conflictKind(e("23503", "lottery_tickets_org_draw_member_number_key"))).toBeNull();
    expect(conflictKind(null)).toBeNull();
    expect(conflictKind("23505")).toBeNull();
  });
});

describe("buyTickets", () => {
  it("a super-admin grant account gets 422 not_allowed and never touches the pool", async () => {
    const pool = { connect: vi.fn(), query: vi.fn() };
    const r = await buyTickets(
      pool,
      { orgId: "o" } as unknown as OrgScope,
      { sub: "s", access: "super_admin", tier: "admin" },
      { requestId: "r", drawId: "d", numbers: ["001"], expectedPrice: null },
    );
    expect(r).toEqual({ ok: false, status: 422, code: "not_allowed" });
    expect(pool.connect).not.toHaveBeenCalled();
    expect(pool.query).not.toHaveBeenCalled();
  });
});
