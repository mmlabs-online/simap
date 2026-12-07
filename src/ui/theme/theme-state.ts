import {
  SEASONS,
  effectiveEffects,
  parseSeason,
  seasonEffects,
  type EffectKey,
  type Season,
  type SeasonState,
} from "@/lib/season";
import { atLeastTier, type Tier } from "@/lib/tier";
import { themeCopy } from "../copy/theme";
import type { ThemeResult } from "./theme-api";

/** Admins open the page (the API enforces it too). */
export function canManageTheme(tier: Tier | null | undefined): boolean {
  return tier ? atLeastTier(tier, "admin") : false;
}

export type SeasonOption = { value: string; label: string };

/** "None" first (value ""), then every season in the registry. */
export function seasonOptions(): SeasonOption[] {
  return [
    { value: "", label: themeCopy.none },
    ...SEASONS.map((s) => ({ value: s.key as string, label: s.name as string })),
  ];
}

export function seasonName(season: Season | null): string {
  return SEASONS.find((s) => s.key === season)?.name ?? themeCopy.none;
}

export type ThemeForm = {
  saved: SeasonState;
  draft: SeasonState;
  status: "idle" | "saving" | "saved" | "error";
  errorCode: string | null;
};

const normalise = (s: SeasonState): SeasonState => {
  const season = parseSeason(s.season);
  return { season, effects: effectiveEffects(season, s.effects) };
};

export const initialForm = (saved: SeasonState): ThemeForm => {
  const state = normalise(saved);
  return { saved: state, draft: state, status: "idle", errorCode: null };
};

/**
 * `""` and any unlisted value mean None. A different season turns on every effect it defines (OQ-128); the same season
 * keeps the draft effects. Clears a previous success or error.
 */
export const selectDraft = (form: ThemeForm, value: string): ThemeForm => {
  const season = parseSeason(value);
  const effects = season === form.draft.season ? form.draft.effects : [...seasonEffects(season)];
  return { ...form, draft: { season, effects }, status: "idle", errorCode: null };
};

/** Turns one effect of the draft season on or off; ignored for an effect the draft season does not define. */
export const toggleEffect = (form: ThemeForm, key: EffectKey, on: boolean): ThemeForm => {
  if (!seasonEffects(form.draft.season).includes(key)) return form;
  const rest = form.draft.effects.filter((k) => k !== key);
  const effects = effectiveEffects(form.draft.season, on ? [...rest, key] : rest);
  return {
    ...form,
    draft: { season: form.draft.season, effects },
    status: "idle",
    errorCode: null,
  };
};

export const isDirty = (form: ThemeForm) =>
  form.draft.season !== form.saved.season ||
  form.draft.effects.join(",") !== form.saved.effects.join(",");

/** `null` when there is nothing to save or a save is running. */
export function startSave(form: ThemeForm): ThemeForm | null {
  if (!isDirty(form) || form.status === "saving") return null;
  return { ...form, status: "saving", errorCode: null };
}

export function settleSave(form: ThemeForm, result: ThemeResult<SeasonState>): ThemeForm {
  if (result.ok) {
    return { saved: result.value, draft: result.value, status: "saved", errorCode: null };
  }
  return { ...form, status: "error", errorCode: result.code };
}

/** Saves the draft; on success applies the season and effects to this app at once. A failure publishes nothing. */
export async function runSave(args: {
  form: ThemeForm;
  put: (state: SeasonState) => Promise<ThemeResult<SeasonState>>;
  publish: (orgId: string, state: SeasonState) => void;
  orgId: string | undefined;
}): Promise<ThemeForm> {
  const result = await args.put(args.form.draft);
  if (result.ok && args.orgId) args.publish(args.orgId, result.value);
  return settleSave(args.form, result);
}
