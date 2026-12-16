import { describe, expect, it } from "vitest";
import type { AiSettingView } from "@/lib/ai-settings";
import type { SeatView } from "@/lib/sprites/layout";
import { aiButtonState, aiSettingWorking, roomHasOccupant, type AiSettingState } from "./ai-gate";

const view = (over: Partial<SeatView> = {}): SeatView => ({
  state: "empty",
  avatarSeed: null,
  name: null,
  look: null,
  ...over,
});
const view_ = (over: Partial<AiSettingView> = {}): AiSettingState => ({
  status: "ready",
  view: {
    provider: "openai",
    model: "m",
    configured: true,
    last4: "1234",
    needs_reentry: false,
    ...over,
  } as AiSettingView,
});
const ready = view_();
const clean = {
  readOnly: false,
  setting: ready,
  occupied: false,
  running: false,
  saving: false,
  dirty: false,
};
const off = (reason: string, reentry?: true) => ({
  kind: "disabled",
  reason,
  ...(reentry ? { reentry } : {}),
});

describe("aiButtonState", () => {
  it("precedence table: one reason per row, first match wins", () => {
    const all = {
      ...clean,
      readOnly: true,
      occupied: true,
      running: true,
      saving: true,
      dirty: true,
    };
    expect(aiButtonState(clean)).toEqual({ kind: "enabled" });
    expect(aiButtonState({ ...all, setting: { status: "loading" } })).toEqual(off("read_only"));
    const { readOnly: _r, ...rest } = all;
    const open = { ...rest, readOnly: false };
    expect(aiButtonState({ ...open, setting: { status: "loading" } })).toEqual(off("checking"));
    expect(aiButtonState({ ...open, setting: { status: "error" } })).toEqual(off("setting_error"));
    expect(aiButtonState({ ...open, setting: view_({ configured: false }) })).toEqual(
      off("setting_off"),
    );
    expect(aiButtonState({ ...open, setting: ready })).toEqual(off("occupied"));
    expect(aiButtonState({ ...open, setting: ready, occupied: false })).toEqual(off("running"));
    expect(aiButtonState({ ...clean, running: false, saving: true, dirty: true })).toEqual(
      off("saving"),
    );
    expect(aiButtonState({ ...clean, dirty: true })).toEqual(off("unsaved"));
  });

  it("needs_reentry gives setting_off with the reentry flag, even when configured is true", () => {
    expect(aiButtonState({ ...clean, setting: view_({ needs_reentry: true }) })).toEqual(
      off("setting_off", true),
    );
    expect(
      aiButtonState({ ...clean, setting: view_({ configured: false, needs_reentry: true }) }),
    ).toEqual(off("setting_off", true));
  });
});

describe("roomHasOccupant", () => {
  it("true for occupied, mine and a cannot seat with an occupant id; false otherwise", () => {
    expect(roomHasOccupant({ a: view({ state: "occupied", avatarSeed: "u" }) })).toBe(true);
    expect(roomHasOccupant({ a: view({ state: "mine", avatarSeed: "u" }) })).toBe(true);
    expect(roomHasOccupant({ a: view({ state: "occupied" }) })).toBe(true);
    expect(roomHasOccupant({ a: view({ state: "cannot", avatarSeed: "u" }) })).toBe(true);
    expect(roomHasOccupant({ a: view({ state: "cannot" }) })).toBe(false);
    expect(roomHasOccupant({ a: view({ state: "pending" }), b: view() })).toBe(false);
    expect(roomHasOccupant({})).toBe(false);
  });
});

describe("aiSettingWorking", () => {
  it("is true only for a ready, configured setting without re-entry", () => {
    expect(aiSettingWorking(ready)).toBe(true);
    expect(aiSettingWorking({ status: "loading" })).toBe(false);
    expect(aiSettingWorking({ status: "error" })).toBe(false);
    expect(aiSettingWorking(view_({ configured: false }))).toBe(false);
    expect(aiSettingWorking(view_({ needs_reentry: true }))).toBe(false);
  });
});
