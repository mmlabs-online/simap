import type { Mission, MissionCreateBody, MissionEditBody } from "@/lib/points/missions";
import { MISSION_DESCRIPTION_MAX } from "@/lib/points/missions";
import { validateMissionCreate } from "@/lib/validate/missions";
import { missionsCopy } from "../copy/missions";
import type { GrantLimits } from "../points/grant-form";
import { formatPoints } from "../points/history-format";
import type { FormField } from "./missions-errors";

export const DESCRIPTION_MAX = MISSION_DESCRIPTION_MAX;

/** Every field as typed. */
export type MissionDraft = {
  title: string;
  description: string;
  link: string;
  reward: string;
  maxClaimants: string;
  dueDate: string;
};

export const EMPTY_DRAFT: MissionDraft = {
  title: "",
  description: "",
  link: "",
  reward: "",
  maxClaimants: "",
  dueDate: "",
};

/** The initial values: empty for a new mission, the mission's own for an edit. */
export const draftFrom = (m?: Mission): MissionDraft =>
  m
    ? {
        title: m.title,
        description: m.description,
        link: m.link ?? "",
        reward: String(m.rewardPoints),
        maxClaimants: m.maxClaimants === null ? "" : String(m.maxClaimants),
        dueDate: m.dueDate ?? "",
      }
    : EMPTY_DRAFT;

/** Code points of the NFC form with CRLF as one line break (what the server counts), for the "n/1000" counter. */
export const descriptionLength = (v: string): number =>
  [...v.replace(/\r\n/g, "\n").normalize("NFC")].length;

export type DraftCheck =
  | { ok: true; body: MissionCreateBody }
  | { ok: false; field: FormField; text: string };

const WHOLE = /^[1-9]\d*$/;

/**
 * Client check before the POST. The shape rules are SIM-169's `validateMissionCreate`, so the client and the
 * server cannot drift; the cap check needs the loaded limits (null skips it). `today` is a UTC+7 day.
 * `original` (an edit): a reward or due date left as it was is not held to the cap or to "today".
 */
export function validateMissionDraft(
  draft: MissionDraft,
  limits: GrantLimits | null,
  today: string,
  original?: Mission,
): DraftCheck {
  const reward = draft.reward.trim();
  const rewardPoints = WHOLE.test(reward) ? Number(reward) : NaN;
  const rewardOk = Number.isSafeInteger(rewardPoints);
  const max = draft.maxClaimants.trim();
  const maxOk = max === "" || WHOLE.test(max);
  const link = draft.link.trim();
  const due = draft.dueDate.trim();
  // The shared validator runs first so an empty draft reports the title (form order); a bad reward or a
  // non-numeric max is stood in for by a valid value here and reported right after.
  const checked = validateMissionCreate(
    {
      title: draft.title,
      description: draft.description,
      link: link === "" ? null : link,
      rewardPoints: rewardOk ? rewardPoints : 1,
      maxClaimants: max === "" || !maxOk ? null : Number(max),
      dueDate: due === "" ? null : due,
    },
    due !== "" && due === original?.dueDate && due < today ? due : today,
  );
  if (!checked.ok && checked.kind === "mission") {
    return { ok: false, field: checked.field, text: missionsCopy.form.errors[checked.field] };
  }
  if (!rewardOk) return { ok: false, field: "reward", text: missionsCopy.form.errors.reward };
  if (limits && rewardPoints !== original?.rewardPoints && rewardPoints > limits.perGrantCap) {
    return {
      ok: false,
      field: "reward",
      text: missionsCopy.form.errors.overCap(formatPoints(limits.perGrantCap)),
    };
  }
  if (!maxOk)
    return { ok: false, field: "maxClaimants", text: missionsCopy.form.errors.maxClaimants };
  if (checked.ok) return { ok: true, body: checked.value };
  return { ok: false, field: "reward", text: missionsCopy.form.errors.reward };
}

/** Form order, for choosing which invalid field takes focus. */
export const FIELD_ORDER: readonly FormField[] = [
  "title",
  "description",
  "link",
  "reward",
  "maxClaimants",
  "dueDate",
];

/** The first field (in form order) that has an error, or null. */
export function firstErrorField(errors: Partial<Record<FormField, string>>): FormField | null {
  return FIELD_ORDER.find((k) => errors[k]) ?? null;
}

/** Only the keys that differ from the mission; `{}` means nothing changed, so no request. */
export function toEditBody(body: MissionCreateBody, mission: Mission): MissionEditBody {
  const out: MissionEditBody = {};
  if (body.title !== mission.title) out.title = body.title;
  if ((body.description ?? "") !== mission.description) out.description = body.description ?? "";
  if ((body.link ?? null) !== mission.link) out.link = body.link ?? null;
  if (body.rewardPoints !== mission.rewardPoints) out.rewardPoints = body.rewardPoints;
  if ((body.maxClaimants ?? null) !== mission.maxClaimants) {
    out.maxClaimants = body.maxClaimants ?? null;
  }
  if ((body.dueDate ?? null) !== mission.dueDate) out.dueDate = body.dueDate ?? null;
  return out;
}
