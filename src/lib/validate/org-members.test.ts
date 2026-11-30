import { describe, expect, it } from "vitest";
import { parseOrgMembersPage } from "./org-members";

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";
const item = (o: Record<string, unknown> = {}) => ({
  user_id: U1,
  email: "a@example.com",
  display_name: "Nguyễn Thị Hạnh",
  status: "active",
  ...o,
});

describe("parseOrgMembersPage", () => {
  it("valid page parsed; extra fields ignored", () => {
    const r = parseOrgMembersPage(
      {
        items: [
          item({ extra: 1, roles: ["x"] }),
          item({ user_id: U2, status: "disabled", email: null, display_name: null }),
        ],
        total: 2,
      },
      100,
    );
    expect(r).toEqual({
      items: [
        { sub: U1, email: "a@example.com", displayName: "Nguyễn Thị Hạnh", status: "active" },
        { sub: U2, email: null, displayName: null, status: "disabled" },
      ],
    });
  });

  it("rejects structural faults", () => {
    const bad: unknown[] = [
      null,
      "x",
      [],
      {},
      { items: "x" },
      { items: [null] },
      { items: [item({ user_id: "nope" })] },
      { items: [item({ user_id: 5 })] },
      { items: [item({ status: "suspended" })] },
      { items: [item({ status: undefined })] },
      { items: [item(), item()] },
      { items: [item(), item({ user_id: U1.toUpperCase() })] },
      { items: [item({ email: null })] },
      { items: [item({ email: "" })] },
      { items: [item({ email: "no-at" })] },
      { items: [item({ email: "a b@example.com" })] },
      { items: [item({ email: `${"a".repeat(250)}@x.co` })] },
    ];
    for (const b of bad) expect(parseOrgMembersPage(b, 100)).toBeNull();
    expect(parseOrgMembersPage({ items: [item(), item({ user_id: U2 })] }, 1)).toBeNull();
  });

  it("user_id lower-cased; display_name normalized, invalid or null -> null", () => {
    const r = parseOrgMembersPage(
      {
        items: [
          item({
            user_id: U1.toUpperCase(),
            display_name: "  Nguyễn   Thị Hạnh ".normalize("NFD"),
          }),
          item({ user_id: U2, display_name: "x".repeat(81) }),
          item({ user_id: "33333333-3333-4333-8333-333333333333", display_name: null }),
          item({ user_id: "44444444-4444-4444-8444-444444444444", display_name: "​" }),
        ],
      },
      100,
    );
    expect(r?.items.map((i) => i.displayName)).toEqual(["Nguyễn Thị Hạnh", null, null, null]);
    expect(r?.items[0].sub).toBe(U1);
  });
});
