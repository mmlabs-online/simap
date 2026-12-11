import { msUntilNextWorkDate, workDateUtc7 } from "@/lib/presence/work-date";
import type { PointsSettings } from "@/lib/points/settings";

/** The sources paid by the PTS-04 auto rules. */
export const AUTO_SOURCES = [
  "checkin",
  "checkin_early",
  "device_return_on_time",
  "profile_complete",
] as const;
export type AutoSource = (typeof AUTO_SOURCES)[number];

/** Source -> the settings keys of its on switch and its points. */
export const AUTO_RULES = {
  checkin: { on: "checkinOn", points: "checkinPoints" },
  checkin_early: { on: "checkinEarlyOn", points: "checkinEarlyPoints" },
  device_return_on_time: { on: "deviceReturnOnTimeOn", points: "deviceReturnOnTimePoints" },
  profile_complete: { on: "profileCompleteOn", points: "profileCompletePoints" },
} as const satisfies Record<AutoSource, { on: keyof PointsSettings; points: keyof PointsSettings }>;

export function autoRuleOn(s: PointsSettings, source: AutoSource): boolean {
  return s[AUTO_RULES[source].on] as boolean;
}

export function autoRulePoints(s: PointsSettings, source: AutoSource): number {
  return s[AUTO_RULES[source].points] as number;
}

const DAY_MS = 24 * 3600_000;

/** PTS-04: true when `at` is strictly before the cutoff (minutes after 00:00 UTC+7) of its work date. */
export function beforeCutoff(at: Date, cutoffMinutes: number): boolean {
  return DAY_MS - msUntilNextWorkDate(at) < cutoffMinutes * 60_000;
}

/** OQ-139: the return started on or before the expiry date in force (work dates compared as `YYYY-MM-DD`). */
export function isReturnOnTime(startedAtIso: string, expiresOn: string | null): boolean {
  return expiresOn !== null && workDateUtc7(new Date(startedAtIso)) <= expiresOn;
}

/** OQ-138: display name changed, photo uploaded and own pixel look saved. */
export function isProfileComplete(p: { named: boolean; photo: boolean; look: boolean }): boolean {
  return p.named && p.photo && p.look;
}

/** The instant a work date (`YYYY-MM-DD`) starts in UTC+7; throws on anything else. */
export function workDateStartIso(workDate: string): string {
  const d = new Date(`${workDate}T00:00:00+07:00`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(workDate) || Number.isNaN(d.getTime())) {
    throw new RangeError("workDateStartIso: invalid work date");
  }
  if (workDateUtc7(d) !== workDate) throw new RangeError("workDateStartIso: invalid work date");
  return d.toISOString();
}

/** Errors a failed auto credit may swallow (class 23 and 42, deadlock, lock timeout, statement timeout). */
export function isSkippableDbError(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code;
  if (typeof code !== "string") return false;
  return (
    code.startsWith("23") || code.startsWith("42") || ["40P01", "55P03", "57014"].includes(code)
  );
}
