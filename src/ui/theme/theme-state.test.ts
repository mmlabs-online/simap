import { describe, expect, it } from "vitest";
import { SEASONS, type SeasonState } from "@/lib/season";
import { themeCopy } from "../copy/theme";
import {
  canManageTheme,
  initialForm,
  isDirty,
  runSave,
  seasonName,
  seasonOptions,
  selectDraft,
  settleSave,
  startSave,
  toggleEffect,
} from "./theme-state";

const NONE: SeasonState = { season: null, effects: [] };
const CH_ALL: SeasonState = { season: "christmas", effects: ["snowfall", "season-cursor"] };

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
  it("initialForm: saved and draft are the effective state, not dirty", () => {
    const f = initialForm({
      season: "christmas",
      effects: ["season-cursor", "snowfall", "x" as never],
    });
    expect(f).toEqual({ saved: CH_ALL, draft: CH_ALL, status: "idle", errorCode: null });
    expect(isDirty(f)).toBe(false);
  });
  it("selectDraft to tet turns on every effect tet defines; christmas -> tet resets to tet's set", () => {
    const tet = { season: "tet", effects: ["snowfall", "season-cursor"] };
    expect(selectDraft(initialForm(NONE), "tet").draft).toEqual(tet);
    const fromCh = initialForm({ season: "christmas", effects: ["season-cursor"] });
    expect(selectDraft(fromCh, "tet").draft).toEqual(tet);
  });
  it("selectDraft: picking a season turns all its effects on; None clears; same season keeps the draft effects", () => {
    const f = { ...initialForm(NONE), status: "error", errorCode: "forbidden" } as const;
    expect(selectDraft(f, "christmas")).toMatchObject({
      draft: CH_ALL,
      status: "idle",
      errorCode: null,
    });
    expect(selectDraft(initialForm(CH_ALL), "").draft).toEqual(NONE);
    expect(selectDraft(initialForm(CH_ALL), "easter").draft).toEqual(NONE);
    expect(selectDraft({ ...initialForm(NONE), status: "saved" }, "christmas").status).toBe("idle");
    const off = initialForm({ season: "christmas", effects: [] });
    expect(selectDraft(off, "christmas").draft.effects).toEqual([]);
    expect(selectDraft(selectDraft(off, ""), "christmas").draft.effects).toEqual(CH_ALL.effects);
  });
  it("toggleEffect: sets/clears a defined effect in canonical order; ignored for an undefined effect or a None draft", () => {
    const f = initialForm(CH_ALL);
    const off = toggleEffect(f, "snowfall", false);
    expect(off.draft.effects).toEqual(["season-cursor"]);
    expect(toggleEffect(off, "snowfall", true).draft.effects).toEqual([
      "snowfall",
      "season-cursor",
    ]);
    const none = initialForm(NONE);
    expect(toggleEffect(none, "snowfall", true)).toBe(none);
    expect(toggleEffect(f, "bogus" as never, true)).toBe(f);
  });
  it("isDirty: season change, effect-only change; same set is clean", () => {
    expect(isDirty(selectDraft(initialForm(NONE), "christmas"))).toBe(true);
    expect(isDirty(toggleEffect(initialForm(CH_ALL), "snowfall", false))).toBe(true);
    const f = toggleEffect(toggleEffect(initialForm(CH_ALL), "snowfall", false), "snowfall", true);
    expect(isDirty(f)).toBe(false);
  });
  it("startSave: null when clean or saving, else status saving", () => {
    expect(startSave(initialForm(NONE))).toBeNull();
    const dirty = selectDraft(initialForm(NONE), "christmas");
    const saving = startSave(dirty);
    expect(saving?.status).toBe("saving");
    expect(startSave(saving!)).toBeNull();
  });
  it("settleSave / runSave: success stores and publishes the server state; failure publishes nothing", async () => {
    const saving = startSave(selectDraft(initialForm(NONE), "christmas"))!;
    expect(settleSave(saving, { ok: true, value: CH_ALL })).toEqual({
      saved: CH_ALL,
      draft: CH_ALL,
      status: "saved",
      errorCode: null,
    });
    expect(settleSave(saving, { ok: false, code: "forbidden" })).toEqual({
      saved: NONE,
      draft: CH_ALL,
      status: "error",
      errorCode: "forbidden",
    });
    const server: SeasonState = { season: "christmas", effects: ["season-cursor"] };
    const published: unknown[] = [];
    const publish = (...a: unknown[]) => void published.push(a);
    const put = async (state: SeasonState) => {
      expect(state).toEqual(CH_ALL);
      return { ok: true as const, value: server };
    };
    const done = await runSave({ form: saving, put, publish, orgId: "org-1" });
    expect(done.saved).toEqual(server);
    expect(published).toEqual([["org-1", server]]);
    published.length = 0;
    const failed = await runSave({
      form: saving,
      put: async () => ({ ok: false as const, code: "invalid_effect" }),
      publish,
      orgId: "org-1",
    });
    expect(failed.status).toBe("error");
    expect(published).toEqual([]);
  });
});
