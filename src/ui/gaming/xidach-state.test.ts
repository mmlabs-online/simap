import { describe, expect, it } from "vitest";
import type { XidachSettingsView } from "@/lib/xidach/settings";
import { initialForm, setEnabled, settleSave, startSave, switchState } from "./xidach-state";

const view = (over: Partial<XidachSettingsView> = {}): XidachSettingsView => ({
  enabled: false,
  pointsOn: true,
  eventRunning: false,
  tables: [],
  ...over,
});

describe("xì dách form", () => {
  it("startSave only when changed and idle", () => {
    const form = initialForm(view());
    expect(startSave(form)).toBeNull();
    const saving = startSave(setEnabled(form, true))!;
    expect(saving.status).toBe("saving");
    expect(switchState(saving)).toEqual({ checked: true, disabled: true });
    expect(startSave(saving)).toBeNull();
  });

  it("points off: shown off and disabled, nothing to save", () => {
    const form = initialForm(view({ enabled: true, pointsOn: false }));
    expect(switchState(form)).toEqual({ checked: false, disabled: true });
    expect(startSave(form)).toBeNull();
    expect(startSave(setEnabled(form, false))).toBeNull();
  });

  it("failure keeps the draft; success takes the server view", () => {
    const saving = startSave(setEnabled(initialForm(view()), true))!;
    const failed = settleSave(saving, { ok: false, code: "points_off" });
    expect(failed).toMatchObject({ enabled: true, status: "error", errorCode: "points_off" });
    expect(setEnabled(failed, false)).toMatchObject({ status: "idle", errorCode: null });
    const value = view({ enabled: true, eventRunning: true });
    expect(settleSave(saving, { ok: true, value })).toEqual({
      ...initialForm(value),
      status: "saved",
    });
  });
});
