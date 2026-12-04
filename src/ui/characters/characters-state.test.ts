import { describe, expect, it } from "vitest";
import { CHARACTER_OPTION_LIMITS } from "@/lib/character-options/types";
import { apiErrorMessage } from "../copy/api";
import { charactersCopy } from "../copy/characters";
import {
  addPlan,
  canManageCharacters,
  counts,
  defaultSelection,
  errorMessage,
  hexInput,
  hiddenToggle,
  isLastVisible,
  listOf,
  moveId,
  renamePlan,
  settleOption,
} from "./characters-state";
import { colour, options, style } from "./test-options";

describe("canManageCharacters", () => {
  it("admin true; manager, user, null, undefined false", () => {
    expect(canManageCharacters("admin")).toBe(true);
    expect(canManageCharacters("manager")).toBe(false);
    expect(canManageCharacters("user")).toBe(false);
    expect(canManageCharacters(null)).toBe(false);
    expect(canManageCharacters(undefined)).toBe(false);
  });
});

describe("listOf and counts", () => {
  it("returns the list of each kind and the hair styles; counts visible and hidden", () => {
    const o = options({ hairStyles: [style(1), style(2, { hidden: true })] });
    expect(listOf(o, "skin")).toBe(o.colours.skin);
    expect(listOf(o, "pants")).toBe(o.colours.pants);
    expect(listOf(o, "hairStyles")).toBe(o.hairStyles);
    expect(counts(o.hairStyles)).toEqual({ visible: 1, hidden: 1 });
    expect(counts(o.colours.skin)).toEqual({ visible: 3, hidden: 0 });
  });
});

describe("isLastVisible", () => {
  const rows = [
    colour("skin", 0, { hidden: true }),
    colour("skin", 1),
    colour("skin", 2, { hidden: true }),
  ];
  it("is true only for the single visible row", () => {
    expect(isLastVisible(rows, "skin-1")).toBe(true);
    expect(isLastVisible(rows, "skin-0")).toBe(false);
    expect(isLastVisible([colour("skin", 0), colour("skin", 1)], "skin-0")).toBe(false);
  });
});

describe("hiddenToggle", () => {
  it("flips hidden", () => {
    expect(hiddenToggle(colour("skin", 0))).toEqual({ hidden: true });
    expect(hiddenToggle(colour("skin", 0, { hidden: true }))).toEqual({ hidden: false });
  });
});

describe("moveId", () => {
  const ids = ["a", "b", "c"];
  it("moves a middle id up and down", () => {
    expect(moveId(ids, "b", -1)).toEqual(["b", "a", "c"]);
    expect(moveId(ids, "b", 1)).toEqual(["a", "c", "b"]);
  });
  it("returns null at the ends and for an unknown id", () => {
    expect(moveId(ids, "a", -1)).toBeNull();
    expect(moveId(ids, "c", 1)).toBeNull();
    expect(moveId(ids, "x", 1)).toBeNull();
  });
  it("keeps the other ids (hidden ones included) where they are", () => {
    expect(moveId(["a", "h", "c"], "c", -1)).toEqual(["a", "c", "h"]);
  });
});

describe("hexInput", () => {
  it("accepts #rrggbb with or without #, any case, trimmed", () => {
    expect(hexInput("#A1B2C3")).toBe("#a1b2c3");
    expect(hexInput("a1b2c3")).toBe("#a1b2c3");
    expect(hexInput(" #a1b2c3 ")).toBe("#a1b2c3");
  });
  it("rejects the rest", () => {
    for (const bad of ["#abc", "zzzzzz", ""]) expect(hexInput(bad)).toBeNull();
  });
});

describe("renamePlan", () => {
  it("blank or over 40 characters is invalid", () => {
    expect(renamePlan("A", "   ")).toEqual({ kind: "invalid" });
    expect(renamePlan("A", "x".repeat(41))).toEqual({ kind: "invalid" });
  });
  it("the same name after trim and space collapse is a noop", () => {
    expect(renamePlan("Da nâu", "  Da   nâu ")).toEqual({ kind: "noop" });
  });
  it("a new name is patched, NFC and collapsed", () => {
    expect(renamePlan("A", "Da  nâu ")).toEqual({ kind: "patch", body: { name: "Da nâu" } });
    expect(renamePlan("A", "Da nâu".normalize("NFD"))).toEqual({
      kind: "patch",
      body: { name: "Da nâu".normalize("NFC") },
    });
  });
});

describe("addPlan", () => {
  it("bad name and bad hex are invalid", () => {
    expect(addPlan("skin", 1, " ", "#aabbcc")).toEqual({ kind: "invalid", field: "name" });
    expect(addPlan("skin", 1, "Tan", "#abc")).toEqual({ kind: "invalid", field: "hex" });
  });
  it("a full list is a limit", () => {
    expect(addPlan("skin", CHARACTER_OPTION_LIMITS.perList, "Tan", "#aabbcc")).toEqual({
      kind: "limit",
    });
  });
  it("a valid add creates with a lowercase hex", () => {
    expect(addPlan("hair", 3, "Teal", "#AABBCC")).toEqual({
      kind: "create",
      body: { kind: "hair", name: "Teal", hex: "#aabbcc" },
    });
  });
});

describe("errorMessage", () => {
  it("names the list for last_option and option_name_taken", () => {
    expect(errorMessage("last_option", "skin")).toBe(
      charactersCopy.errors.lastOption("skin colour"),
    );
    expect(errorMessage("last_option", "hairStyles")).toContain("hair style");
    expect(errorMessage("option_name_taken", "pants")).toContain("pants and shoes colour");
  });
  it("maps the other codes; an unknown code falls back to the API copy", () => {
    expect(errorMessage("option_limit", "skin")).toBe(charactersCopy.errors.limit);
    expect(errorMessage("invalid_option", "skin")).toBe(charactersCopy.errors.invalidOption);
    expect(errorMessage("invalid_order", "skin")).toBe(charactersCopy.errors.staleOrder);
    expect(errorMessage("forbidden", "skin")).toBe(apiErrorMessage("forbidden"));
  });
});

describe("settleOption", () => {
  it("ok and not_found are done", () => {
    expect(settleOption({ ok: true }, "skin")).toEqual({ kind: "done" });
    expect(settleOption({ ok: false, code: "not_found" }, "skin")).toEqual({ kind: "done" });
  });
  it("last_option: error naming the list, and a reload", () => {
    expect(settleOption({ ok: false, code: "last_option" }, "skin")).toEqual({
      kind: "error",
      message: charactersCopy.errors.lastOption("skin colour"),
      reload: true,
    });
  });
  it("invalid_order reloads; option_name_taken does not", () => {
    expect(settleOption({ ok: false, code: "invalid_order" }, "hair")).toMatchObject({
      reload: true,
    });
    expect(settleOption({ ok: false, code: "option_name_taken" }, "hair")).toMatchObject({
      kind: "error",
      reload: false,
    });
  });
});

describe("defaultSelection", () => {
  it("is the first visible row of each list, skipping a hidden first row", () => {
    const o = options({
      colours: {
        ...options().colours,
        skin: [colour("skin", 0, { hidden: true }), colour("skin", 1)],
      },
      hairStyles: [style(4, { hidden: true }), style(5)],
    });
    const sel = defaultSelection(o);
    expect(sel.skin).toBe("skin-1");
    expect(sel.hair).toBe("hair-0");
    expect(sel.hairStyles).toBe("style-5");
  });
});
