import { describe, expect, it } from "vitest";
import {
  descriptionLength,
  draftFrom,
  EMPTY_DRAFT,
  firstErrorField,
  toEditBody,
  validateMissionDraft,
  type MissionDraft,
} from "./mission-form";
import { item } from "./fixtures";

const TODAY = "2026-12-09";
const LIMITS = { perGrantCap: 50, monthlyBudget: null, used: null, remaining: null };
const draft = (over: Partial<MissionDraft> = {}): MissionDraft => ({
  ...EMPTY_DRAFT,
  title: "Khảo sát",
  reward: "10",
  ...over,
});
const check = (over: Partial<MissionDraft>, limits = LIMITS as typeof LIMITS | null) =>
  validateMissionDraft(draft(over), limits, TODAY);
const fieldOf = (r: ReturnType<typeof check>) => (r.ok ? null : r.field);

describe("validateMissionDraft", () => {
  it("empty draft -> title error (form order); a valid title with no reward -> reward error", () => {
    const r = validateMissionDraft(EMPTY_DRAFT, LIMITS, TODAY);
    expect(r.ok).toBe(false);
    expect(fieldOf(r)).toBe("title");
    expect(fieldOf(check({ title: "" }))).toBe("title");
    expect(fieldOf(check({ reward: "" }))).toBe("reward");
    expect(fieldOf(check({ reward: "", link: "http://x.example" }))).toBe("link");
  });
  it("a 100-char Vietnamese title typed NFD is ok and the body title is NFC", () => {
    const nfd = "Ế".normalize("NFD").repeat(100);
    const r = check({ title: nfd });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.body.title).toBe("Ế".repeat(100));
    expect(fieldOf(check({ title: "a".repeat(101) }))).toBe("title");
  });
  it("reward: empty, 0, 1.5 and abc are errors; over the cap names it; limits null skips the cap", () => {
    for (const reward of ["", "0", "1.5", "abc"]) expect(fieldOf(check({ reward }))).toBe("reward");
    const over = check({ reward: "60" });
    expect(over).toEqual({ ok: false, field: "reward", text: "Up to 50 cookies per mission" });
    expect(check({ reward: "50" }).ok).toBe(true);
    expect(check({ reward: "60" }, null).ok).toBe(true);
  });
  it("link: http is an error; empty is null; whitespace is trimmed", () => {
    expect(fieldOf(check({ link: "http://x.example" }))).toBe("link");
    const empty = check({ link: "" });
    expect(empty.ok && empty.body.link).toBeNull();
    const trimmed = check({ link: "  https://forms.example/x  " });
    expect(trimmed.ok && trimmed.body.link).toBe("https://forms.example/x");
  });
  it("maxClaimants: empty is null; 0 and 2.5 are errors; 1000 ok, 1001 error", () => {
    const empty = check({ maxClaimants: "" });
    expect(empty.ok && empty.body.maxClaimants).toBeNull();
    expect(fieldOf(check({ maxClaimants: "0" }))).toBe("maxClaimants");
    expect(fieldOf(check({ maxClaimants: "2.5" }))).toBe("maxClaimants");
    expect(check({ maxClaimants: "1000" }).ok).toBe(true);
    expect(fieldOf(check({ maxClaimants: "1001" }))).toBe("maxClaimants");
  });
  it("dueDate: empty is null; yesterday (UTC+7) is an error; today is ok", () => {
    const empty = check({ dueDate: "" });
    expect(empty.ok && empty.body.dueDate).toBeNull();
    expect(fieldOf(check({ dueDate: "2026-12-08" }))).toBe("dueDate");
    expect(check({ dueDate: "2026-12-09" }).ok).toBe(true);
  });
  it("description: 1,001 code points is an error; CRLF counts as one break", () => {
    expect(fieldOf(check({ description: "a".repeat(1001) }))).toBe("description");
    expect(check({ description: "a".repeat(1000) }).ok).toBe(true);
    expect(descriptionLength("a\r\nb")).toBe(3);
    expect(descriptionLength("𝒜".repeat(3))).toBe(3);
  });
  it("an edit keeps an unchanged reward over the cap and an unchanged past due date", () => {
    const m = item({ rewardPoints: 80, dueDate: "2026-12-01" });
    const r = validateMissionDraft(draftFrom(m), LIMITS, TODAY, m);
    expect(r.ok).toBe(true);
    const changed = validateMissionDraft(draft({ reward: "90" }), LIMITS, TODAY, m);
    expect(fieldOf(changed)).toBe("reward");
  });
});

describe("toEditBody", () => {
  const m = item({ link: "https://forms.example/x", dueDate: "2026-12-24", maxClaimants: 5 });
  const body = (over: Partial<MissionDraft>) => {
    const r = validateMissionDraft({ ...draftFrom(m), ...over }, LIMITS, TODAY, m);
    if (!r.ok) throw new Error(r.text);
    return toEditBody(r.body, m);
  };
  it("unchanged draft -> {} (no request)", () => {
    expect(body({})).toEqual({});
  });
  it("only the reward changed -> { rewardPoints }", () => {
    expect(body({ reward: "20" })).toEqual({ rewardPoints: 20 });
  });
  it("link cleared -> { link: null }; due date cleared -> { dueDate: null }; max cleared -> null", () => {
    expect(body({ link: "" })).toEqual({ link: null });
    expect(body({ dueDate: "" })).toEqual({ dueDate: null });
    expect(body({ maxClaimants: "" })).toEqual({ maxClaimants: null });
  });
});

describe("firstErrorField", () => {
  it("returns the first errored field in form order, or null", () => {
    expect(firstErrorField({})).toBeNull();
    expect(firstErrorField({ dueDate: "x", reward: "y" })).toBe("reward");
    expect(firstErrorField({ dueDate: "x", title: "y", link: "z" })).toBe("title");
    expect(firstErrorField({ maxClaimants: "x" })).toBe("maxClaimants");
  });
});
