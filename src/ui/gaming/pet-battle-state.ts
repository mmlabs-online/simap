import {
  PET_BATTLE_RANGES,
  type PetBattleSettings,
  type PetBattleSettingsField,
  type PetBattleView,
} from "@/lib/pet-battle/settings";
import { petBattleCopy } from "../copy/pet-battle";
import type { PetBattleResult } from "./pet-battle-api";

/** The switch is a boolean, the amounts are the typed text. */
export type PetBattleDraft = { enabled: boolean; maxStake: string; dailyStakeCap: string };

export type PetBattleForm = {
  saved: PetBattleView;
  draft: PetBattleDraft;
  status: "idle" | "saving" | "saved" | "error";
  errorCode: string | null;
  /** The field a server 422 named. */
  errorField: PetBattleSettingsField | null;
};

export type PetBattleFieldErrors = { maxStake?: string; dailyStakeCap?: string };

export const draftFromSettings = (s: PetBattleSettings): PetBattleDraft => ({
  enabled: s.enabled,
  maxStake: String(s.maxStake),
  dailyStakeCap: String(s.dailyStakeCap),
});

const WHOLE = /^[0-9]+$/;

function parseNumber(text: string, [min, max]: readonly [number, number]): number | null {
  const t = text.trim();
  if (!WHOLE.test(t)) return null;
  const n = Number(t);
  return n >= min && n <= max ? n : null;
}

/** Field errors; the same rules as the API. The cap is compared with the stake only when the stake is valid. */
export function validateDraft(d: PetBattleDraft): PetBattleFieldErrors {
  const errors: PetBattleFieldErrors = {};
  const stake = parseNumber(d.maxStake, PET_BATTLE_RANGES.maxStake);
  const cap = parseNumber(d.dailyStakeCap, PET_BATTLE_RANGES.dailyStakeCap);
  if (stake === null) errors.maxStake = petBattleCopy.errors.maxStake;
  if (cap === null) errors.dailyStakeCap = petBattleCopy.errors.dailyStakeCap;
  else if (stake !== null && cap < stake) {
    errors.dailyStakeCap = petBattleCopy.errors.capBelowStake;
  }
  return errors;
}

/**
 * The errors to show: a field's own once it differs from the saved value (the cap's also when only the stake changed,
 * because the two are compared), and the field a server 422 named.
 */
export function visibleErrors(form: PetBattleForm): PetBattleFieldErrors {
  const all = validateDraft(form.draft);
  const saved = draftFromSettings(form.saved.settings);
  const stakeTouched = form.draft.maxStake !== saved.maxStake;
  const errors: PetBattleFieldErrors = {};
  if (all.maxStake && stakeTouched) errors.maxStake = all.maxStake;
  if (all.dailyStakeCap && (stakeTouched || form.draft.dailyStakeCap !== saved.dailyStakeCap)) {
    errors.dailyStakeCap = all.dailyStakeCap;
  }
  const field = form.status === "error" ? form.errorField : null;
  if (field === "maxStake" || field === "dailyStakeCap") {
    errors[field] = all[field] ?? petBattleCopy.errors[field];
  }
  return errors;
}

/** `null` while the draft is invalid. While cookies are off the switch cannot change, so the stored value is sent. */
export function settingsFromDraft(form: PetBattleForm): PetBattleSettings | null {
  const d = form.draft;
  if (Object.keys(validateDraft(d)).length > 0) return null;
  return {
    enabled: form.saved.pointsOn ? d.enabled : form.saved.settings.enabled,
    maxStake: Number(d.maxStake.trim()),
    dailyStakeCap: Number(d.dailyStakeCap.trim()),
  };
}

export const initialForm = (saved: PetBattleView): PetBattleForm => ({
  saved,
  draft: draftFromSettings(saved.settings),
  status: "idle",
  errorCode: null,
  errorField: null,
});

/** Changes one draft field; clears a previous success or error. */
export function setField<K extends keyof PetBattleDraft>(
  form: PetBattleForm,
  key: K,
  value: PetBattleDraft[K],
): PetBattleForm {
  return {
    ...form,
    draft: { ...form.draft, [key]: value },
    status: "idle",
    errorCode: null,
    errorField: null,
  };
}

export const isDirty = (form: PetBattleForm) =>
  JSON.stringify(form.draft) !== JSON.stringify(draftFromSettings(form.saved.settings));

/** `null` when there is nothing to save, the draft is invalid or a save is running. */
export function startSave(form: PetBattleForm): PetBattleForm | null {
  if (!isDirty(form) || form.status === "saving" || !settingsFromDraft(form)) return null;
  return { ...form, status: "saving", errorCode: null, errorField: null };
}

/** Success replaces the form with the server's view; a failure keeps the draft so it can be corrected. */
export function settleSave(
  form: PetBattleForm,
  result: PetBattleResult<PetBattleView>,
): PetBattleForm {
  if (result.ok) return { ...initialForm(result.value), status: "saved" };
  return { ...form, status: "error", errorCode: result.code, errorField: result.field ?? null };
}

/** Points off: the switch is disabled and shows off, whatever is stored (as GAM-01). */
export function switchState(form: PetBattleForm): { checked: boolean; disabled: boolean } {
  if (!form.saved.pointsOn) return { checked: false, disabled: true };
  return { checked: form.draft.enabled, disabled: form.status === "saving" };
}
