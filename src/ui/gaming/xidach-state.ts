import type { XidachSettingsView } from "@/lib/xidach/settings";
import type { SwitchResult } from "./xidach-api";

/** The form of a Gaming section that only has an on/off switch (xì dách, tug-of-war). */
export type SwitchForm<V extends { enabled: boolean; pointsOn: boolean }> = {
  saved: V;
  /** The draft of the switch. */
  enabled: boolean;
  status: "idle" | "saving" | "saved" | "error";
  errorCode: string | null;
};

export type XidachForm = SwitchForm<XidachSettingsView>;

type View = { enabled: boolean; pointsOn: boolean };

export const initialForm = <V extends View>(saved: V): SwitchForm<V> => ({
  saved,
  enabled: saved.enabled,
  status: "idle",
  errorCode: null,
});

/** Changes the switch; clears a previous success or error. */
export const setEnabled = <V extends View>(
  form: SwitchForm<V>,
  enabled: boolean,
): SwitchForm<V> => ({
  ...form,
  enabled,
  status: "idle",
  errorCode: null,
});

/** Points off: the switch is disabled and shows off, whatever is stored (as GAM-01). */
export function switchState<V extends View>(
  form: SwitchForm<V>,
): { checked: boolean; disabled: boolean } {
  if (!form.saved.pointsOn) return { checked: false, disabled: true };
  return { checked: form.enabled, disabled: form.status === "saving" };
}

export const isDirty = <V extends View>(form: SwitchForm<V>) =>
  form.saved.pointsOn && form.enabled !== form.saved.enabled;

/** `null` when there is nothing to save or a save is running. */
export function startSave<V extends View>(form: SwitchForm<V>): SwitchForm<V> | null {
  if (!isDirty(form) || form.status === "saving") return null;
  return { ...form, status: "saving", errorCode: null };
}

/** Success replaces the form with the server's view; a failure keeps the draft. */
export function settleSave<V extends View>(
  form: SwitchForm<V>,
  result: SwitchResult<V>,
): SwitchForm<V> {
  if (result.ok) return { ...initialForm(result.value), status: "saved" };
  return { ...form, status: "error", errorCode: result.code };
}
