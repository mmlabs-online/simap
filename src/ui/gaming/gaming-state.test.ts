import { describe, expect, it } from "vitest";
import { LOTTERY_SETTINGS_DEFAULTS, type LotteryAdminView } from "@/lib/lottery/settings";
import {
  canManageGaming,
  formFromSettings,
  initialForm,
  intervalOptions,
  isDirty,
  setField,
  settingsFromForm,
  settleSave,
  startSave,
  statusKind,
  switchState,
  validateForm,
} from "./gaming-state";

const view = (over: Partial<LotteryAdminView> = {}): LotteryAdminView => ({
  settings: LOTTERY_SETTINGS_DEFAULTS,
  pointsOn: true,
  draw: null,
  kiosk: null,
  ...over,
});
const draw = { drawNo: 12, drawAt: "2026-12-16T09:00:00.000000Z", jackpot: 1000, ticketsSold: 0 };
const draft = (over = {}) => ({ ...formFromSettings(LOTTERY_SETTINGS_DEFAULTS), ...over });

describe("gaming-state", () => {
  it("canManageGaming: admin true; manager, user, null false", () => {
    expect(canManageGaming("admin")).toBe(true);
    expect(canManageGaming("manager")).toBe(false);
    expect(canManageGaming("user")).toBe(false);
    expect(canManageGaming(null)).toBe(false);
  });

  it("validateForm mirrors the server", () => {
    for (const t of ["1", "1000", " 10 "])
      expect(validateForm(draft({ ticketPrice: t }))).toEqual({});
    for (const t of ["0", "1001", "+5", "1.5", "1e3", "", "-5"]) {
      expect(validateForm(draft({ ticketPrice: t })).ticketPrice).toBeTruthy();
    }
    for (const t of ["0", "100000"])
      expect(validateForm(draft({ startingJackpot: t }))).toEqual({});
    expect(validateForm(draft({ startingJackpot: "100001" })).startingJackpot).toBeTruthy();
    expect(validateForm(draft({ intervalHours: 5 })).intervalHours).toBeTruthy();
  });

  it("twoDigitPrize: 0 and 10000 valid; empty, 1.5, -1, 10001, abc invalid; round trips", () => {
    for (const t of ["0", "100", "10000"])
      expect(validateForm(draft({ twoDigitPrize: t }))).toEqual({});
    for (const t of ["", "1.5", "-1", "10001", "abc"])
      expect(validateForm(draft({ twoDigitPrize: t })).twoDigitPrize).toBeTruthy();
    expect(
      formFromSettings({ ...LOTTERY_SETTINGS_DEFAULTS, twoDigitPrize: 250 }).twoDigitPrize,
    ).toBe("250");
    const r = settingsFromForm(setField(initialForm(view()), "twoDigitPrize", " 250 "));
    expect(r.ok && r.value.twoDigitPrize).toBe(250);
  });

  it("isDirty / startSave: clean null; invalid null; saving null; dirty valid saving", () => {
    const clean = initialForm(view());
    expect(isDirty(clean)).toBe(false);
    expect(startSave(clean)).toBeNull();
    expect(startSave(setField(clean, "ticketPrice", "0"))).toBeNull();
    const dirty = setField(clean, "ticketPrice", "20");
    expect(startSave({ ...dirty, status: "saving" })).toBeNull();
    expect(startSave(dirty)?.status).toBe("saving");
  });

  it("settleSave: ok replaces the view; 422 keeps the draft and sets the field; 409 keeps the code", () => {
    const form = setField(initialForm(view()), "ticketPrice", "20");
    const next = view({ settings: { ...LOTTERY_SETTINGS_DEFAULTS, ticketPrice: 20 }, draw });
    const ok = settleSave(form, { ok: true, value: next });
    expect(ok.status).toBe("saved");
    expect(ok.saved).toBe(next);
    expect(ok.draft.ticketPrice).toBe("20");
    const bad = settleSave(form, { ok: false, code: "invalid_settings", field: "ticketPrice" });
    expect(bad).toMatchObject({
      status: "error",
      errorCode: "invalid_settings",
      errorField: "ticketPrice",
    });
    expect(bad.draft).toEqual(form.draft);
    const off = settleSave(form, { ok: false, code: "points_off" });
    expect(off).toMatchObject({ status: "error", errorCode: "points_off", errorField: null });
  });

  it("settingsFromForm sends the stored enabled while cookies are off; exactly six keys", () => {
    const off = initialForm(
      view({ pointsOn: false, settings: { ...LOTTERY_SETTINGS_DEFAULTS, enabled: true } }),
    );
    const r = settingsFromForm(setField(off, "ticketPrice", "30"));
    expect(r.ok && r.value.enabled).toBe(true);
    const on = settingsFromForm(setField(initialForm(view()), "enabled", true));
    expect(on.ok && on.value.enabled).toBe(true);
    expect(on.ok && Object.keys(on.value).sort()).toEqual(
      [
        "enabled",
        "intervalHours",
        "showWinnerNames",
        "startingJackpot",
        "ticketPrice",
        "twoDigitPrize",
      ].sort(),
    );
    expect(settingsFromForm(setField(initialForm(view()), "ticketPrice", "x")).ok).toBe(false);
  });

  it("switchState: cookies on follows the draft; cookies off is unchecked and disabled", () => {
    const f = setField(initialForm(view()), "enabled", true);
    expect(switchState(f)).toEqual({ checked: true, disabled: false });
    expect(switchState({ ...f, status: "saving" })).toEqual({ checked: true, disabled: true });
    const off = initialForm(
      view({ pointsOn: false, settings: { ...LOTTERY_SETTINGS_DEFAULTS, enabled: true } }),
    );
    expect(switchState(off)).toEqual({ checked: false, disabled: true });
  });

  it("statusKind: none, open, offPending", () => {
    expect(statusKind(view())).toBe("none");
    const on = { ...LOTTERY_SETTINGS_DEFAULTS, enabled: true };
    expect(statusKind(view({ draw, settings: on }))).toBe("open");
    expect(statusKind(view({ draw }))).toBe("offPending");
    expect(statusKind(view({ draw, settings: on, pointsOn: false }))).toBe("offPending");
  });

  it("intervalOptions: 8 options in order with 1 hour / 4 hours labels", () => {
    const o = intervalOptions();
    expect(o.map((x) => x.value)).toEqual([1, 2, 3, 4, 6, 8, 12, 24]);
    expect(o[0]!.label).toBe("1 hour");
    expect(o[3]!.label).toBe("4 hours");
  });
});
