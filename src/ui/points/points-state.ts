import {
  CUTOFF_STEP_MINUTES,
  LIMIT_KEYS,
  LIMIT_MIN,
  MUSIC_PRICE_MAX,
  MUSIC_PRICE_MIN,
  POINTS_SETTINGS_COLUMNS,
  POINTS_VALUE_MAX,
  POINTS_VALUE_MIN,
  SETTINGS_INT_MAX,
  type PointsSettings,
} from "@/lib/points/settings";
import { atLeastTier, type Tier } from "@/lib/tier";
import { pointsCopy } from "../copy/points";
import type { PointsResult } from "./points-api";

/** Admins open the page (the API enforces it too). */
export function canManagePoints(tier: Tier | null | undefined): boolean {
  return tier ? atLeastTier(tier, "admin") : false;
}

export type BooleanKey =
  | "enabled"
  | "checkinOn"
  | "checkinEarlyOn"
  | "deviceReturnOnTimeOn"
  | "profileCompleteOn"
  | "eventRankingOn";
export type NumberKey = Exclude<keyof PointsSettings, BooleanKey | "checkinCutoffMinutes">;
export type FieldKey = keyof PointsSettings;

/** Booleans stay booleans, the cutoff is minutes from a select, every other number is the typed text. */
export type PointsDraft = {
  [K in keyof PointsSettings]: PointsSettings[K] extends boolean
    ? boolean
    : K extends "checkinCutoffMinutes"
      ? number
      : string;
};

export type PointsForm = {
  saved: PointsSettings;
  draft: PointsDraft;
  status: "idle" | "saving" | "saved" | "error";
  errorCode: string | null;
};

export type FieldErrors = Partial<Record<FieldKey, string>>;

const BOUNDS: Record<NumberKey, [number, number]> = {
  checkinPoints: [POINTS_VALUE_MIN, POINTS_VALUE_MAX],
  checkinEarlyPoints: [POINTS_VALUE_MIN, POINTS_VALUE_MAX],
  deviceReturnOnTimePoints: [POINTS_VALUE_MIN, POINTS_VALUE_MAX],
  profileCompletePoints: [POINTS_VALUE_MIN, POINTS_VALUE_MAX],
  kudosPoints: [POINTS_VALUE_MIN, POINTS_VALUE_MAX],
  managerGrantCap: [LIMIT_MIN.managerGrantCap, SETTINGS_INT_MAX],
  adminGrantCap: [LIMIT_MIN.adminGrantCap, SETTINGS_INT_MAX],
  kudosWeeklyBudget: [LIMIT_MIN.kudosWeeklyBudget, SETTINGS_INT_MAX],
  kudosPairLimit: [LIMIT_MIN.kudosPairLimit, SETTINGS_INT_MAX],
  managerWeeklyBudget: [LIMIT_MIN.managerWeeklyBudget, SETTINGS_INT_MAX],
  musicUploadPrice: [MUSIC_PRICE_MIN, MUSIC_PRICE_MAX],
  musicQueuePrice: [MUSIC_PRICE_MIN, MUSIC_PRICE_MAX],
  musicSkipPrice: [MUSIC_PRICE_MIN, MUSIC_PRICE_MAX],
};

/** A price field whose trimmed text is `0` reads "free" (PTS-12). */
export function musicPriceIsFree(text: string): boolean {
  return text.trim() === "0";
}

const LAST_CUTOFF = 24 * 60 - CUTOFF_STEP_MINUTES;
const pad = (n: number) => String(n).padStart(2, "0");

export function minutesToTime(minutes: number): string | null {
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > LAST_CUTOFF) return null;
  if (minutes % CUTOFF_STEP_MINUTES !== 0) return null;
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

export function timeToMinutes(time: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!m) return null;
  const minutes = Number(m[1]) * 60 + Number(m[2]);
  return minutes % CUTOFF_STEP_MINUTES === 0 ? minutes : null;
}

export type CutoffOption = { value: number; label: string };

/** 00:00 to 23:45 in 15-minute steps (UTC+7). */
export function cutoffOptions(): CutoffOption[] {
  const out: CutoffOption[] = [];
  for (let v = 0; v <= LAST_CUTOFF; v += CUTOFF_STEP_MINUTES) {
    out.push({ value: v, label: minutesToTime(v) as string });
  }
  return out;
}

export function formFromSettings(s: PointsSettings): PointsDraft {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(POINTS_SETTINGS_COLUMNS) as FieldKey[]) {
    const v = s[key];
    out[key] = typeof v === "number" && key !== "checkinCutoffMinutes" ? String(v) : v;
  }
  return out as PointsDraft;
}

const WHOLE = /^[0-9]+$/;

function parseNumber(text: string, [min, max]: [number, number]): number | null {
  const t = text.trim();
  if (!WHOLE.test(t)) return null;
  const n = Number(t);
  return n >= min && n <= max ? n : null;
}

/** Field errors; the same rules as the API (range, the 15-minute step, Manager cap against Admin cap and budget). */
export function validateForm(draft: PointsDraft): FieldErrors {
  const errors: FieldErrors = {};
  const values: Partial<Record<NumberKey, number>> = {};
  for (const key of Object.keys(BOUNDS) as NumberKey[]) {
    const n = parseNumber(draft[key], BOUNDS[key]);
    if (n === null) {
      errors[key] = (LIMIT_KEYS as readonly string[]).includes(key)
        ? pointsCopy.errors.wholeAtLeast(BOUNDS[key][0])
        : pointsCopy.errors.whole(...BOUNDS[key]);
    } else values[key] = n;
  }
  const { managerGrantCap: cap, adminGrantCap: admin, managerWeeklyBudget: budget } = values;
  if (cap !== undefined && admin !== undefined && cap > admin) {
    errors.managerGrantCap = pointsCopy.errors.managerOverAdmin;
  } else if (cap !== undefined && budget !== undefined && budget !== 0 && cap > budget) {
    errors.managerGrantCap = pointsCopy.errors.managerOverBudget;
  }
  return errors;
}

export type SettingsResult =
  | { ok: true; value: PointsSettings }
  | { ok: false; errors: FieldErrors };

export function settingsFromForm(draft: PointsDraft): SettingsResult {
  const errors = validateForm(draft);
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(POINTS_SETTINGS_COLUMNS) as FieldKey[]) {
    const v = draft[key];
    out[key] = typeof v === "string" ? Number(v.trim()) : v;
  }
  return { ok: true, value: out as PointsSettings };
}

export const initialForm = (saved: PointsSettings): PointsForm => ({
  saved,
  draft: formFromSettings(saved),
  status: "idle",
  errorCode: null,
});

/** Changes one draft field; clears a previous success or error. */
export function setField<K extends FieldKey>(
  form: PointsForm,
  key: K,
  value: PointsDraft[K],
): PointsForm {
  return { ...form, draft: { ...form.draft, [key]: value }, status: "idle", errorCode: null };
}

export const isDirty = (form: PointsForm) =>
  JSON.stringify(form.draft) !== JSON.stringify(formFromSettings(form.saved));

/** `null` when there is nothing to save, the draft is invalid or a save is running. */
export function startSave(form: PointsForm): PointsForm | null {
  if (!isDirty(form) || form.status === "saving") return null;
  if (!settingsFromForm(form.draft).ok) return null;
  return { ...form, status: "saving", errorCode: null };
}

/** Success replaces the draft with the server's values; a failure keeps the draft so it can be corrected. */
export function settleSave(form: PointsForm, result: PointsResult<PointsSettings>): PointsForm {
  if (result.ok) return { ...initialForm(result.value), status: "saved" };
  return { ...form, status: "error", errorCode: result.code };
}
