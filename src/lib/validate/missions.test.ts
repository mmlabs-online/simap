import { describe, expect, it } from "vitest";
import { validateMissionCreate, validateMissionEdit } from "./missions";

const TODAY = "2026-12-09";
const ok = { title: "Survey", rewardPoints: 5 };
const create = (extra: Record<string, unknown>) =>
  validateMissionCreate({ ...ok, ...extra }, TODAY);
const mission = (field: string) => ({ ok: false, kind: "mission", field });
const BODY = { ok: false, kind: "body" };
const POINTS = { ok: false, kind: "points" };

describe("create: title", () => {
  it("refuses empty, blank, 101 chars, control and format characters", () => {
    for (const t of ["", "   ", "a".repeat(101), "a\u0000b", "a​b", "a\nb"]) {
      expect(create({ title: t })).toEqual(mission("title"));
    }
  });
  it("accepts 100 NFD Vietnamese code points and returns NFC", () => {
    const nfc = "Khảo sát".repeat(13).slice(0, 100);
    const nfd = nfc.normalize("NFD");
    expect(nfd.length).toBeGreaterThan(100);
    const r = create({ title: nfd });
    expect(r).toMatchObject({ ok: true, value: { title: nfc } });
    expect([...(r as { value: { title: string } }).value.title]).toHaveLength(100);
  });
});

describe("create: description", () => {
  it("1,001 refused; 1,000 with CRLF stored as LF; control refused; default empty", () => {
    expect(create({ description: "a".repeat(1001) })).toEqual(mission("description"));
    expect(create({ description: "\u0007" })).toEqual(mission("description"));
    const r = create({ description: `${"a".repeat(498)}\r\n${"b".repeat(500)}` });
    expect(r).toMatchObject({ ok: true });
    expect((r as { value: { description: string } }).value.description).toBe(
      `${"a".repeat(498)}\n${"b".repeat(500)}`,
    );
    expect(create({ description: "a\tb\nc" })).toMatchObject({ ok: true });
    expect(create({})).toMatchObject({ ok: true });
    expect((create({}) as { value: object }).value).not.toHaveProperty("description");
  });
});

describe("create: link", () => {
  it("refuses non-https, uppercase scheme, no host, whitespace, userinfo, over 2,048", () => {
    for (const l of [
      "http://x",
      "HTTPS://x",
      "https://",
      "https://a b",
      "javascript:alert(1)",
      "https://user@host.example/",
      "https://user:pw@host.example/",
      `https://x.example/${"a".repeat(2040)}`,
    ]) {
      expect(create({ link: l })).toEqual(mission("link"));
    }
  });
  it("accepts 2,048 exactly, empty and null become null, a normal link is kept as typed", () => {
    expect(create({ link: `https://x.example/${"a".repeat(2048 - 18)}` })).toMatchObject({
      ok: true,
    });
    expect(create({ link: "" })).toMatchObject({ ok: true, value: { link: null } });
    expect(create({ link: null })).toMatchObject({ ok: true, value: { link: null } });
    expect(create({ link: "https://forms.example/x?y=1" })).toMatchObject({
      ok: true,
      value: { link: "https://forms.example/x?y=1" },
    });
  });
});

describe("create: reward, max claimants, due date", () => {
  it("reward bounds", () => {
    for (const r of [0, 1001, 1.5]) expect(create({ rewardPoints: r })).toEqual(POINTS);
    expect(create({ rewardPoints: "5" })).toEqual(BODY);
    for (const r of [1, 1000]) expect(create({ rewardPoints: r })).toMatchObject({ ok: true });
  });
  it("max claimants", () => {
    for (const m of [0, 1001, 2.5])
      expect(create({ maxClaimants: m })).toEqual(mission("maxClaimants"));
    for (const m of [null, 1]) expect(create({ maxClaimants: m })).toMatchObject({ ok: true });
  });
  it("due date: real, not before today (UTC+7 day passed by the caller)", () => {
    for (const d of ["2026-02-30", "2026-12-08", "09/12/2026"]) {
      expect(create({ dueDate: d })).toEqual(mission("dueDate"));
    }
    expect(create({ dueDate: TODAY })).toMatchObject({ ok: true, value: { dueDate: TODAY } });
    expect(create({ dueDate: null })).toMatchObject({ ok: true });
  });
  it("shape: unknown key, array, null title, missing reward", () => {
    expect(create({ extra: 1 })).toEqual(BODY);
    expect(validateMissionCreate([], TODAY)).toEqual(BODY);
    expect(create({ title: null })).toEqual(BODY);
    expect(validateMissionCreate({ title: "x" }, TODAY)).toEqual(BODY);
  });
});

describe("edit", () => {
  it("empty and null for non-nullable fields are body errors; partial edits pass", () => {
    expect(validateMissionEdit({}, TODAY)).toEqual(BODY);
    expect(validateMissionEdit({ description: null }, TODAY)).toEqual(BODY);
    expect(validateMissionEdit({ title: null }, TODAY)).toEqual(BODY);
    expect(validateMissionEdit({ link: null }, TODAY)).toEqual({ ok: true, value: { link: null } });
    expect(validateMissionEdit({ rewardPoints: 20 }, TODAY)).toEqual({
      ok: true,
      value: { rewardPoints: 20 },
    });
  });
});
