import type { XidachSettingsView } from "@/lib/xidach/settings";
import type { XidachResult } from "./xidach-api";

export type XidachForm = {
  saved: XidachSettingsView;
  /** The draft of the switch. */
  enabled: boolean;
  status: "idle" | "saving" | "saved" | "error";
  errorCode: string | null;
};

export const initialForm = (saved: XidachSettingsView): XidachForm => ({
  saved,
  enabled: saved.enabled,
  status: "idle",
  errorCode: null,
});

/** Changes the switch; clears a previous success or error. */
export const setEnabled = (form: XidachForm, enabled: boolean): XidachForm => ({
  ...form,
  enabled,
  status: "idle",
  errorCode: null,
});

/** Points off: the switch is disabled and shows off, whatever is stored (as GAM-01). */
export function switchState(form: XidachForm): { checked: boolean; disabled: boolean } {
  if (!form.saved.pointsOn) return { checked: false, disabled: true };
  return { checked: form.enabled, disabled: form.status === "saving" };
}

export const isDirty = (form: XidachForm) =>
  form.saved.pointsOn && form.enabled !== form.saved.enabled;

/** `null` when there is nothing to save or a save is running. */
export function startSave(form: XidachForm): XidachForm | null {
  if (!isDirty(form) || form.status === "saving") return null;
  return { ...form, status: "saving", errorCode: null };
}

/** Success replaces the form with the server's view; a failure keeps the draft. */
export function settleSave(form: XidachForm, result: XidachResult): XidachForm {
  if (result.ok) return { ...initialForm(result.value), status: "saved" };
  return { ...form, status: "error", errorCode: result.code };
}
