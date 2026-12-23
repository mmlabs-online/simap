import { describe, expect, it } from "vitest";
import {
  CUTOFF_STEP_MINUTES,
  POINTS_DEFAULTS,
  POINTS_SETTINGS_COLUMNS,
  POINTS_VALUE_MAX,
  SETTINGS_INT_MAX,
  type PointsSettings,
} from "@/lib/points/settings";
import {
  canManagePoints,
  cutoffOptions,
  formFromSettings,
  initialForm,
  isDirty,
  minutesToTime,
  musicPriceIsFree,
  setField,
  settingsFromForm,
  settleSave,
  startSave,
  timeToMinutes,
  validateForm,
  type NumberKey,
  type PointsDraft,
} from "./points-state";

const draft = (over: Partial<PointsDraft> = {}): PointsDraft => ({
  ...formFromSettings(POINTS_DEFAULTS),
  ...over,
});
const CUSTOM: PointsSettings = {
  enabled: true,
  checkinOn: false,
  checkinPoints: 2,
  checkinEarlyOn: false,
  checkinEarlyPoints: 7,
  deviceReturnOnTimeOn: true,
  deviceReturnOnTimePoints: 8,
  profileCompleteOn: false,
  profileCompletePoints: 9,
  checkinCutoffMinutes: 495,
  kudosPoints: 10,
  kudosWeeklyBudget: 0,
  kudosPairLimit: 4,
  managerGrantCap: 20,
  managerWeeklyBudget: 100,
  adminGrantCap: 900,
  musicUploadPrice: 0,
  musicQueuePrice: 3,
  musicSkipPrice: 1000,
  eventRankingOn: true,
};

describe("canManagePoints", () => {
  it("admin only", () => {
    expect(canManagePoints("admin")).toBe(true);
    expect(canManagePoints("manager")).toBe(false);
    expect(canManagePoints("user")).toBe(false);
    expect(canManagePoints(undefined)).toBe(false);
  });
});

describe("cutoff helpers", () => {
  it("minutesToTime and timeToMinutes", () => {
    expect(minutesToTime(0)).toBe("00:00");
    expect(minutesToTime(540)).toBe("09:00");
    expect(minutesToTime(1425)).toBe("23:45");
    expect(timeToMinutes("09:00")).toBe(540);
    for (const o of cutoffOptions()) expect(timeToMinutes(minutesToTime(o.value)!)).toBe(o.value);
    for (const n of [-15, 1440, 545]) expect(minutesToTime(n)).toBeNull();
    for (const t of ["9:00", "24:00", "09:05"]) expect(timeToMinutes(t)).toBeNull();
  });
  it("cutoffOptions: 96 sorted unique options in 15-minute steps", () => {
    const o = cutoffOptions();
    expect(o).toHaveLength(96);
    expect(o[0]).toEqual({ value: 0, label: "00:00" });
    expect(o.at(-1)).toEqual({ value: 1425, label: "23:45" });
    expect(o.find((x) => x.value === 540)?.label).toBe("09:00");
    o.forEach((x, i) => expect(x.value).toBe(i * CUTOFF_STEP_MINUTES));
    expect(new Set(o.map((x) => x.label)).size).toBe(96);
  });
});

describe("formFromSettings / settingsFromForm", () => {
  it("defaults: switches, strings and the cutoff minutes", () => {
    const d = formFromSettings(POINTS_DEFAULTS);
    expect(d.enabled).toBe(false);
    expect(d.checkinEarlyOn).toBe(true);
    expect(d.checkinEarlyPoints).toBe("5");
    expect(d.checkinCutoffMinutes).toBe(540);
    expect([d.kudosPoints, d.kudosWeeklyBudget, d.kudosPairLimit]).toEqual(["5", "3", "2"]);
    expect([d.managerGrantCap, d.managerWeeklyBudget, d.adminGrantCap]).toEqual([
      "50",
      "300",
      "500",
    ]);
  });
  it("round trips defaults and a custom row with exactly the 19 keys", () => {
    for (const s of [POINTS_DEFAULTS, CUSTOM]) {
      const r = settingsFromForm(formFromSettings(s));
      expect(r).toEqual({ ok: true, value: s });
      if (r.ok)
        expect(Object.keys(r.value).sort()).toEqual(Object.keys(POINTS_SETTINGS_COLUMNS).sort());
    }
  });
  it("checkin rule round-trips", () => {
    const d = formFromSettings({ ...POINTS_DEFAULTS, checkinOn: true, checkinPoints: 3 });
    expect([d.checkinOn, d.checkinPoints]).toEqual([true, "3"]);
    const r = settingsFromForm(d);
    expect(r.ok && [r.value.checkinOn, r.value.checkinPoints]).toEqual([true, 3]);
  });
  it("trims spaces", () => {
    const r = settingsFromForm(draft({ kudosPoints: " 12 " }));
    expect(r.ok && r.value.kudosPoints).toBe(12);
  });
});

describe("validateForm", () => {
  const pointsKeys: NumberKey[] = [
    "checkinEarlyPoints",
    "deviceReturnOnTimePoints",
    "profileCompletePoints",
    "kudosPoints",
  ];
  it("points fields: bad values refused, 1 and 1000 accepted", () => {
    for (const key of pointsKeys) {
      for (const v of ["0", "1001", "1.5", "", " ", "abc", "1e3", "-5"]) {
        expect(validateForm(draft({ [key]: v }))[key], `${key} ${v}`).toBeTruthy();
      }
      expect(validateForm(draft({ [key]: "1" }))[key]).toBeUndefined();
      expect(validateForm(draft({ [key]: String(POINTS_VALUE_MAX) }))[key]).toBeUndefined();
    }
  });
  it("music prices: 0..1000 accepted; 1.5, -1, 1001 and empty give a field error; 0 reads free", () => {
    for (const key of ["musicUploadPrice", "musicQueuePrice", "musicSkipPrice"] as const) {
      for (const v of ["0", "1", "1000"])
        expect(validateForm(draft({ [key]: v }))[key]).toBeUndefined();
      for (const v of ["1.5", "-1", "1001", "", " "]) {
        expect(validateForm(draft({ [key]: v }))[key], `${key} ${v}`).toBeTruthy();
      }
    }
    expect(musicPriceIsFree("0")).toBe(true);
    expect(musicPriceIsFree(" 0 ")).toBe(true);
    for (const v of ["", "1", "00.5", "10", "abc"]) expect(musicPriceIsFree(v)).toBe(false);
    const r = settingsFromForm(draft({ musicUploadPrice: " 0 ", musicSkipPrice: "7" }));
    expect(
      r.ok && [r.value.musicUploadPrice, r.value.musicQueuePrice, r.value.musicSkipPrice],
    ).toEqual([0, 1, 7]);
  });
  it("checkinPoints range", () => {
    for (const v of ["0", "1001", "abc"])
      expect(validateForm(draft({ checkinPoints: v })).checkinPoints).toBeTruthy();
    for (const v of ["1", "1000"])
      expect(validateForm(draft({ checkinPoints: v })).checkinPoints).toBeUndefined();
  });
  it("limits: lower bound kept, no fixed maximum, the integer ceiling and bad text refused", () => {
    const at = (k: NumberKey, v: string) => validateForm(draft({ [k]: v }))[k];
    expect(at("kudosWeeklyBudget", "200")).toBeUndefined();
    expect(at("kudosWeeklyBudget", "0")).toBeUndefined();
    expect(at("kudosPairLimit", "50")).toBeUndefined();
    expect(at("kudosPairLimit", "0")).toBeTruthy();
    expect(at("adminGrantCap", "5000")).toBeUndefined();
    expect(at("adminGrantCap", "0")).toBeTruthy();
    expect(at("managerGrantCap", "0")).toBeTruthy();
    expect(at("managerWeeklyBudget", "100001")).toBeUndefined();
    expect(at("managerWeeklyBudget", "0")).toBeUndefined();
    expect(at("adminGrantCap", String(SETTINGS_INT_MAX))).toBeUndefined();
    for (const k of [
      "kudosWeeklyBudget",
      "kudosPairLimit",
      "managerGrantCap",
      "managerWeeklyBudget",
      "adminGrantCap",
    ] as const) {
      for (const v of ["-1", "1.5", String(SETTINGS_INT_MAX + 1), "", "abc"]) {
        expect(at(k, v), `${k} ${v}`).toBeTruthy();
      }
    }
    expect(at("kudosPairLimit", "0")).toBe(
      "Enter a whole number, 1 or more (at most 2,147,483,647).",
    );
  });
  it("cross-field: Manager cap against Admin cap and Manager budget", () => {
    expect(
      validateForm(draft({ managerGrantCap: "60", managerWeeklyBudget: "50" })).managerGrantCap,
    ).toBeTruthy();
    expect(
      validateForm(draft({ managerGrantCap: "600", adminGrantCap: "500" })).managerGrantCap,
    ).toBeTruthy();
    expect(validateForm(draft({ managerGrantCap: "50", managerWeeklyBudget: "50" }))).toEqual({});
    expect(validateForm(draft({ managerGrantCap: "200", managerWeeklyBudget: "0" }))).toEqual({});
  });
  it("a switched-off rule keeps its points validated", () => {
    expect(
      validateForm(draft({ checkinEarlyOn: false, checkinEarlyPoints: "0" })).checkinEarlyPoints,
    ).toBeTruthy();
  });
  it("defaults are valid", () => {
    expect(validateForm(draft())).toEqual({});
  });
});

describe("form flow", () => {
  const form = initialForm(POINTS_DEFAULTS);
  it("setField marks dirty and clears a previous status", () => {
    expect(isDirty(form)).toBe(false);
    const err = { ...form, status: "error" as const, errorCode: "invalid_points" };
    const next = setField(err, "enabled", true);
    expect(next).toMatchObject({ status: "idle", errorCode: null });
    expect(isDirty(next)).toBe(true);
    expect(isDirty(setField(next, "enabled", false))).toBe(false);
  });
  it("startSave: null when clean, invalid or saving; otherwise saving", () => {
    expect(startSave(form)).toBeNull();
    expect(startSave(setField(form, "kudosPoints", "0"))).toBeNull();
    const dirty = setField(form, "enabled", true);
    expect(startSave({ ...dirty, status: "saving" })).toBeNull();
    expect(startSave(dirty)?.status).toBe("saving");
  });
  it("settleSave: ok replaces the draft, errors keep it", () => {
    const saving = { ...setField(form, "kudosPoints", "9"), status: "saving" as const };
    const ok = settleSave(saving, { ok: true, value: { ...POINTS_DEFAULTS, kudosPoints: 9 } });
    expect(ok.status).toBe("saved");
    expect(ok.saved.kudosPoints).toBe(9);
    expect(isDirty(ok)).toBe(false);
    const e422 = settleSave(saving, { ok: false, code: "invalid_points" });
    expect(e422).toMatchObject({ status: "error", errorCode: "invalid_points" });
    expect(e422.draft.kudosPoints).toBe("9");
    expect(settleSave(saving, { ok: false, code: "forbidden" }).errorCode).toBe("forbidden");
  });
});
