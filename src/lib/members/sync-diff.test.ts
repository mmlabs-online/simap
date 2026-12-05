import { describe, expect, it } from "vitest";
import type { UpstreamMember } from "@/lib/validate/org-members";
import { diffMembers, type LocalMember } from "./sync-diff";

const S1 = "11111111-1111-4111-8111-111111111111";
const S2 = "22222222-2222-4222-8222-222222222222";
const up = (o: Partial<UpstreamMember> = {}): UpstreamMember => ({
  sub: S1,
  email: "hanh@example.com",
  displayName: "Nguyễn Thị Hạnh",
  status: "active",
  ...o,
});
const loc = (o: Partial<LocalMember> = {}): LocalMember => ({
  id: "m1",
  sub: S1,
  email: "hanh@example.com",
  displayName: "hanh",
  profileConfirmed: false,
  leftOrgAt: null,
  tier: null,
  ...o,
});
const empty = { create: [], update: [], leave: [], returned: [], tier: [] };

describe("diffMembers", () => {
  it("upstream active user with no row -> create with the Identity name", () => {
    expect(diffMembers([up()], []).create).toEqual([
      { sub: S1, email: "hanh@example.com", displayName: "Nguyễn Thị Hạnh", tier: null },
    ]);
  });

  it("null display name -> create with defaultDisplayName(email)", () => {
    expect(diffMembers([up({ displayName: null })], []).create[0].displayName).toBe("hanh");
  });

  it("upstream disabled user with no row -> skipped", () => {
    expect(diffMembers([up({ status: "disabled", email: null, displayName: null })], [])).toEqual(
      empty,
    );
  });

  it("existing unconfirmed member whose name is the email default -> name updated", () => {
    expect(diffMembers([up()], [loc()]).update).toEqual([
      { id: "m1", sub: S1, displayName: "Nguyễn Thị Hạnh" },
    ]);
  });

  it("existing confirmed member -> name never changed", () => {
    expect(diffMembers([up()], [loc({ profileConfirmed: true })])).toEqual(empty);
  });

  it("unconfirmed member with a Manager-edited name -> name kept", () => {
    expect(diffMembers([up()], [loc({ displayName: "Chị Hạnh" })])).toEqual(empty);
  });

  it("email changed upstream -> email updated (and the default name follows); disabled keeps email", () => {
    const r = diffMembers([up({ email: "new@example.com", displayName: null })], [loc()]);
    expect(r.update).toEqual([{ id: "m1", sub: S1, email: "new@example.com", displayName: "new" }]);
    expect(
      diffMembers([up({ status: "disabled", email: null, displayName: null })], [loc()]),
    ).toEqual(empty);
  });

  it("local member absent upstream -> leave; already left -> nothing", () => {
    expect(diffMembers([], [loc()]).leave).toEqual([{ id: "m1", sub: S1 }]);
    expect(diffMembers([], [loc({ leftOrgAt: "2026-11-01T00:00:00Z" })])).toEqual(empty);
  });

  it("left member present upstream (active or disabled) -> returned", () => {
    const left = loc({ leftOrgAt: "2026-11-01T00:00:00Z", displayName: "Nguyễn Thị Hạnh" });
    expect(diffMembers([up()], [left]).returned).toEqual([{ id: "m1", sub: S1 }]);
    expect(
      diffMembers([up({ status: "disabled", email: null, displayName: null })], [left]).returned,
    ).toEqual([{ id: "m1", sub: S1 }]);
  });

  it("disabled upstream existing member -> no field change, not left", () => {
    expect(
      diffMembers([up({ status: "disabled", email: null, displayName: null })], [loc()]),
    ).toEqual(empty);
  });

  it("same input twice -> second diff empty", () => {
    const first = diffMembers(
      [up(), up({ sub: S2, email: "b@example.com", displayName: null })],
      [loc(), loc({ id: "m3", sub: "33333333-3333-4333-8333-333333333333" })],
    );
    const after: LocalMember[] = [
      loc({ displayName: "Nguyễn Thị Hạnh" }),
      ...first.create.map((c, i) =>
        loc({ id: `n${i}`, sub: c.sub, email: c.email, displayName: c.displayName }),
      ),
      loc({
        id: "m3",
        sub: "33333333-3333-4333-8333-333333333333",
        leftOrgAt: "2026-11-30T00:00:00Z",
      }),
    ];
    expect(
      diffMembers([up(), up({ sub: S2, email: "b@example.com", displayName: null })], after),
    ).toEqual(empty);
  });

  it("Vietnamese name and email in NFD upstream equal the NFC local values -> no update", () => {
    const email = "nguyễn@example.com";
    expect(
      diffMembers(
        [up({ email: email.normalize("NFD"), displayName: "nguyễn".normalize("NFD") })],
        [loc({ email: email.normalize("NFC"), displayName: "nguyễn".normalize("NFC") })],
      ),
    ).toEqual(empty);
  });

  it("create carries the upstream tier (undefined -> null)", () => {
    expect(diffMembers([up({ tier: "manager" })], []).create[0].tier).toBe("manager");
    expect(diffMembers([up()], []).create[0].tier).toBeNull();
  });

  it("tier list: changed listed; equal not listed; undefined never listed; tier-only adds nothing to update", () => {
    const changed = diffMembers(
      [up({ tier: "admin", displayName: null })],
      [loc({ tier: "user" })],
    );
    expect(changed.tier).toEqual([{ id: "m1", tier: "admin" }]);
    expect(changed.update).toEqual([]);
    expect(diffMembers([up({ tier: "user" })], [loc({ tier: "user" })]).tier).toEqual([]);
    expect(diffMembers([up({ tier: undefined })], [loc({ tier: "user" })]).tier).toEqual([]);
    expect(diffMembers([up({ tier: null })], [loc({ tier: "user" })]).tier).toEqual([
      { id: "m1", tier: null },
    ]);
  });

  it("disabled upstream with a non-null local tier -> tier null listed; with null -> nothing", () => {
    const d = up({ status: "disabled", email: null, displayName: null, tier: "admin" });
    expect(diffMembers([d], [loc({ tier: "manager" })]).tier).toEqual([{ id: "m1", tier: null }]);
    expect(diffMembers([d], [loc({ tier: null })]).tier).toEqual([]);
  });

  it("left member listed again gets returned and its tier refreshed", () => {
    const r = diffMembers(
      [up({ tier: "manager" })],
      [loc({ leftOrgAt: "2026-01-01T00:00:00.000Z", tier: "user" })],
    );
    expect(r.returned).toEqual([{ id: "m1", sub: S1 }]);
    expect(r.tier).toEqual([{ id: "m1", tier: "manager" }]);
  });

  it("empty upstream list -> every non-left local member leaves", () => {
    const r = diffMembers([], [loc(), loc({ id: "m2", sub: S2 })]);
    expect(r.leave.map((l) => l.id)).toEqual(["m1", "m2"]);
  });
});
