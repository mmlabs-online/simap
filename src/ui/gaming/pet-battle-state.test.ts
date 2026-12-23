import { describe, expect, it } from "vitest";
import type { PetBattleView } from "@/lib/pet-battle/settings";
import { petBattleCopy } from "../copy/pet-battle";
import {
  initialForm,
  isDirty,
  setField,
  settingsFromDraft,
  settleSave,
  startSave,
  switchState,
  validateDraft,
  visibleErrors,
  type PetBattleDraft,
} from "./pet-battle-state";

const view = (over: Partial<PetBattleView> = {}): PetBattleView => ({
  settings: { enabled: false, maxStake: 20, dailyStakeCap: 50 },
  pointsOn: true,
  arenas: [],
  ...over,
});
const draft = (maxStake: string, dailyStakeCap: string): PetBattleDraft => ({
  enabled: false,
  maxStake,
  dailyStakeCap,
});
const { errors } = petBattleCopy;

describe("validateDraft", () => {
  it("whole numbers inside the ranges, the cap not below the stake", () => {
    for (const ok of [draft("1", "1"), draft("1000", "10000"), draft(" 20 ", "20")]) {
      expect(validateDraft(ok)).toEqual({});
    }
    for (const t of ["", "0", "1001", "1.5", "-1", "1e2"]) {
      expect(validateDraft(draft(t, "10000")).maxStake).toBe(errors.maxStake);
    }
    for (const t of ["", "0", "10001"]) {
      expect(validateDraft(draft("20", t)).dailyStakeCap).toBe(errors.dailyStakeCap);
    }
    expect(validateDraft(draft("40", "39"))).toEqual({ dailyStakeCap: errors.capBelowStake });
  });

  it("an invalid stake is not compared with the cap", () => {
    expect(validateDraft(draft("5000", "50"))).toEqual({ maxStake: errors.maxStake });
  });
});

describe("visibleErrors", () => {
  it("raising only the stake above the saved cap shows the cap error", () => {
    const form = setField(initialForm(view()), "maxStake", "60");
    expect(visibleErrors(form)).toEqual({ dailyStakeCap: errors.capBelowStake });
  });

  it("changing only the cap shows no stake error", () => {
    const saved = view({ settings: { enabled: false, maxStake: 20, dailyStakeCap: 50 } });
    const form = setField(initialForm(saved), "dailyStakeCap", "0");
    expect(visibleErrors(form)).toEqual({ dailyStakeCap: errors.dailyStakeCap });
    expect(visibleErrors(initialForm(saved))).toEqual({});
  });
});

describe("save steps", () => {
  it("startSave only for a valid, changed, idle form", () => {
    const form = initialForm(view());
    expect(startSave(form)).toBeNull();
    expect(startSave(setField(form, "maxStake", "0"))).toBeNull();
    const next = startSave(setField(form, "maxStake", "30"))!;
    expect(next.status).toBe("saving");
    expect(startSave(next)).toBeNull();
  });

  it("points off: the switch shows off and disabled, and the stored value is sent back", () => {
    const form = initialForm(
      view({ pointsOn: false, settings: { enabled: true, maxStake: 20, dailyStakeCap: 50 } }),
    );
    expect(switchState(form)).toEqual({ checked: false, disabled: true });
    const changed = setField(setField(form, "enabled", false), "maxStake", "30");
    expect(settingsFromDraft(changed)).toEqual({ enabled: true, maxStake: 30, dailyStakeCap: 50 });
  });

  it("a failed save keeps the draft and shows the field the server named", () => {
    const form = startSave(setField(initialForm(view()), "maxStake", "30"))!;
    const failed = settleSave(form, { ok: false, code: "invalid_settings", field: "maxStake" });
    expect(failed.draft.maxStake).toBe("30");
    expect(failed.status).toBe("error");
    expect(visibleErrors(failed).maxStake).toBe(errors.maxStake);
  });

  it("a success takes the server view", () => {
    const form = startSave(setField(initialForm(view()), "maxStake", "30"))!;
    const value = view({ settings: { enabled: true, maxStake: 31, dailyStakeCap: 70 } });
    const done = settleSave(form, { ok: true, value });
    expect(done.status).toBe("saved");
    expect(done.draft).toEqual({ enabled: true, maxStake: "31", dailyStakeCap: "70" });
    expect(isDirty(done)).toBe(false);
  });
});
