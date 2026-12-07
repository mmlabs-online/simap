import { describe, expect, it } from "vitest";
import { SEASONS } from "@/lib/season";
import { themeCopy } from "../copy/theme";
import {
  canManageTheme,
  initialForm,
  isDirty,
  seasonName,
  seasonOptions,
  selectDraft,
  settleSave,
  startSave,
} from "./theme-state";

describe("theme-state", () => {
  it("canManageTheme: admin true; manager, user, null, undefined false", () => {
    expect(canManageTheme("admin")).toBe(true);
    for (const t of ["manager", "user", null, undefined] as const)
      expect(canManageTheme(t)).toBe(false);
  });
  it("seasonOptions: None first, then every registry entry in order", () => {
    expect(seasonOptions()).toEqual([
      { value: "", label: themeCopy.none },
      ...SEASONS.map((s) => ({ value: s.key, label: s.name })),
    ]);
  });
  it("seasonName: key gives the registry name; null gives None", () => {
    expect(seasonName("christmas")).toBe("Christmas");
    expect(seasonName(null)).toBe(themeCopy.none);
  });
  it("initialForm: draft is the saved value, idle, not dirty", () => {
    const f = initialForm("christmas");
    expect(f).toEqual({ saved: "christmas", draft: "christmas", status: "idle", errorCode: null });
    expect(isDirty(f)).toBe(false);
  });
  it("selectDraft: '' and unknown are null, a key is kept; clears a saved or error status", () => {
    const f = { ...initialForm(null), status: "error", errorCode: "forbidden" } as const;
    expect(selectDraft(f, "christmas")).toMatchObject({
      draft: "christmas",
      status: "idle",
      errorCode: null,
    });
    expect(selectDraft(initialForm("christmas"), "").draft).toBeNull();
    expect(selectDraft(initialForm("christmas"), "easter").draft).toBeNull();
    expect(selectDraft({ ...initialForm(null), status: "saved" }, "christmas").status).toBe("idle");
  });
  it("startSave: null when clean or saving, else status saving", () => {
    expect(startSave(initialForm(null))).toBeNull();
    const dirty = selectDraft(initialForm(null), "christmas");
    const saving = startSave(dirty);
    expect(saving?.status).toBe("saving");
    expect(startSave(saving!)).toBeNull();
  });
  it("settleSave: ok sets saved and draft; failure keeps saved and draft with the code", () => {
    const saving = startSave(selectDraft(initialForm(null), "christmas"))!;
    expect(settleSave(saving, { ok: true, value: "christmas" })).toEqual({
      saved: "christmas",
      draft: "christmas",
      status: "saved",
      errorCode: null,
    });
    expect(settleSave(saving, { ok: false, code: "forbidden" })).toEqual({
      saved: null,
      draft: "christmas",
      status: "error",
      errorCode: "forbidden",
    });
  });
});
