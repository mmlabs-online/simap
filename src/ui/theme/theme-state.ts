import { SEASONS, parseSeason, type Season } from "@/lib/season";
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
  saved: Season | null;
  draft: Season | null;
  status: "idle" | "saving" | "saved" | "error";
  errorCode: string | null;
};

export const initialForm = (saved: Season | null): ThemeForm => ({
  saved,
  draft: saved,
  status: "idle",
  errorCode: null,
});

/** `""` and any unlisted value mean None. Clears a previous success or error. */
export const selectDraft = (form: ThemeForm, value: string): ThemeForm => ({
  ...form,
  draft: parseSeason(value),
  status: "idle",
  errorCode: null,
});

export const isDirty = (form: ThemeForm) => form.draft !== form.saved;

/** `null` when there is nothing to save or a save is running. */
export function startSave(form: ThemeForm): ThemeForm | null {
  if (!isDirty(form) || form.status === "saving") return null;
  return { ...form, status: "saving", errorCode: null };
}

export function settleSave(form: ThemeForm, result: ThemeResult<Season | null>): ThemeForm {
  if (result.ok) {
    return { saved: result.value, draft: result.value, status: "saved", errorCode: null };
  }
  return { ...form, status: "error", errorCode: result.code };
}

/** Saves the draft; on success applies the season to this app at once. A failure publishes nothing. */
export async function runSave(args: {
  form: ThemeForm;
  put: (season: Season | null) => Promise<ThemeResult<Season | null>>;
  publish: (orgId: string, season: Season | null) => void;
  orgId: string | undefined;
}): Promise<ThemeForm> {
  const result = await args.put(args.form.draft);
  if (result.ok && args.orgId) args.publish(args.orgId, result.value);
  return settleSave(args.form, result);
}
