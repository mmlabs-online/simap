import { LOTTERY_INTERVALS } from "@/lib/lottery/types";
import {
  LOTTERY_RANGES,
  type LotteryAdminView,
  type LotterySettings,
  type LotterySettingsField,
} from "@/lib/lottery/settings";
import { atLeastTier, type Tier } from "@/lib/tier";
import { gamingCopy } from "../copy/gaming";
import type { GamingResult } from "./gaming-api";

/** Admins open the page (the API enforces it too). */
export function canManageGaming(tier: Tier | null | undefined): boolean {
  return tier ? atLeastTier(tier, "admin") : false;
}

/** Booleans stay booleans, the interval comes from a select, the amounts are the typed text. */
export type GamingDraft = {
  enabled: boolean;
  intervalHours: number;
  ticketPrice: string;
  startingJackpot: string;
  twoDigitPrize: string;
  showWinnerNames: boolean;
};

export type GamingForm = {
  saved: LotteryAdminView;
  draft: GamingDraft;
  status: "idle" | "saving" | "saved" | "error";
  errorCode: string | null;
  /** The field a server 422 named. */
  errorField: LotterySettingsField | null;
};

export type FieldErrors = Partial<Record<LotterySettingsField, string>>;

export const formFromSettings = (s: LotterySettings): GamingDraft => ({
  enabled: s.enabled,
  intervalHours: s.intervalHours,
  ticketPrice: String(s.ticketPrice),
  startingJackpot: String(s.startingJackpot),
  twoDigitPrize: String(s.twoDigitPrize),
  showWinnerNames: s.showWinnerNames,
});

const WHOLE = /^[0-9]+$/;

function parseNumber(text: string, [min, max]: readonly [number, number]): number | null {
  const t = text.trim();
  if (!WHOLE.test(t)) return null;
  const n = Number(t);
  return n >= min && n <= max ? n : null;
}

/** Field errors; the same rules as the API (OQ-277). */
export function validateForm(d: GamingDraft): FieldErrors {
  const errors: FieldErrors = {};
  if (!(LOTTERY_INTERVALS as readonly number[]).includes(d.intervalHours)) {
    errors.intervalHours = gamingCopy.errors.intervalHours;
  }
  if (parseNumber(d.ticketPrice, LOTTERY_RANGES.ticketPrice) === null) {
    errors.ticketPrice = gamingCopy.errors.ticketPrice;
  }
  if (parseNumber(d.startingJackpot, LOTTERY_RANGES.startingJackpot) === null) {
    errors.startingJackpot = gamingCopy.errors.startingJackpot;
  }
  if (parseNumber(d.twoDigitPrize, LOTTERY_RANGES.twoDigitPrize) === null) {
    errors.twoDigitPrize = gamingCopy.errors.twoDigitPrize;
  }
  return errors;
}

export type SettingsResult =
  | { ok: true; value: LotterySettings }
  | { ok: false; errors: FieldErrors };

/** While cookies are off the switch cannot change, so the stored `enabled` is sent (the engine resumes later). */
export function settingsFromForm(form: GamingForm): SettingsResult {
  const d = form.draft;
  const errors = validateForm(d);
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      enabled: form.saved.pointsOn ? d.enabled : form.saved.settings.enabled,
      intervalHours: d.intervalHours,
      ticketPrice: Number(d.ticketPrice.trim()),
      startingJackpot: Number(d.startingJackpot.trim()),
      twoDigitPrize: Number(d.twoDigitPrize.trim()),
      showWinnerNames: d.showWinnerNames,
    },
  };
}

export const initialForm = (saved: LotteryAdminView): GamingForm => ({
  saved,
  draft: formFromSettings(saved.settings),
  status: "idle",
  errorCode: null,
  errorField: null,
});

/** Changes one draft field; clears a previous success or error. */
export function setField<K extends keyof GamingDraft>(
  form: GamingForm,
  key: K,
  value: GamingDraft[K],
): GamingForm {
  return {
    ...form,
    draft: { ...form.draft, [key]: value },
    status: "idle",
    errorCode: null,
    errorField: null,
  };
}

export const isDirty = (form: GamingForm) =>
  JSON.stringify(form.draft) !== JSON.stringify(formFromSettings(form.saved.settings));

/** `null` when there is nothing to save, the draft is invalid or a save is running. */
export function startSave(form: GamingForm): GamingForm | null {
  if (!isDirty(form) || form.status === "saving") return null;
  if (!settingsFromForm(form).ok) return null;
  return { ...form, status: "saving", errorCode: null, errorField: null };
}

/** Success replaces form and status with the server's view; a failure keeps the draft so it can be corrected. */
export function settleSave(form: GamingForm, result: GamingResult<LotteryAdminView>): GamingForm {
  if (result.ok) return { ...initialForm(result.value), status: "saved" };
  return { ...form, status: "error", errorCode: result.code, errorField: result.field ?? null };
}

/** Points off: the switch is disabled and shows off, whatever is stored (GAM-01). */
export function switchState(form: GamingForm): { checked: boolean; disabled: boolean } {
  if (!form.saved.pointsOn) return { checked: false, disabled: true };
  return { checked: form.draft.enabled, disabled: form.status === "saving" };
}

/** `none`: no draw; `open`: a draw is selling or closing; `offPending`: SiLoteri is off but the draw still settles. */
export function statusKind(view: LotteryAdminView): "none" | "open" | "offPending" {
  if (!view.draw) return "none";
  return view.settings.enabled && view.pointsOn ? "open" : "offPending";
}

export const intervalOptions = (): { value: number; label: string }[] =>
  LOTTERY_INTERVALS.map((h) => ({ value: h, label: gamingCopy.interval.option(h) }));
