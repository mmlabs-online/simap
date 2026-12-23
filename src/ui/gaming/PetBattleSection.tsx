import Link from "next/link";
import { useId } from "react";
import { POINTS_PATH } from "@/lib/nav";
import type { PetBattleArena } from "@/lib/pet-battle/settings";
import { apiErrorMessage } from "../copy/api";
import { petBattleCopy as copy } from "../copy/pet-battle";
import { Button } from "../Button";
import { Card } from "../Card";
import { Group, NumberField, Switch } from "../points/PointsSettingsView";
import {
  isDirty,
  settingsFromDraft,
  switchState,
  visibleErrors,
  type PetBattleDraft,
  type PetBattleForm,
} from "./pet-battle-state";

export type PetBattleSectionProps = {
  form: PetBattleForm;
  onChange: <K extends keyof PetBattleDraft>(key: K, value: PetBattleDraft[K]) => void;
  onSave: () => void;
};

const ROOMS_PATH = "/rooms";
const LINK = "text-label font-semibold text-text-primary underline";

/** The Pet battles card on the Gaming page: where the arenas are, then the settings form (GAM-08). Pure. */
export function PetBattleSection({ form, onChange, onSave }: PetBattleSectionProps) {
  const saving = form.status === "saving";
  const headingId = useId();
  const pointsHintId = useId();
  const sw = switchState(form);
  const pointsOff = !form.saved.pointsOn;
  const errors = visibleErrors(form);
  // A server error that no shown field explains.
  const alert =
    form.status === "error" &&
    form.errorField !== "maxStake" &&
    form.errorField !== "dailyStakeCap";

  return (
    <Card className="flex max-w-3xl flex-col gap-6 p-6">
      <div className="flex flex-col gap-1">
        <h2 id={headingId} className="text-title text-text-primary">
          {copy.title}
        </h2>
        <p className="text-body text-text-secondary">{copy.lead}</p>
      </div>
      <Arenas arenas={form.saved.arenas} />
      <form
        className="flex flex-col gap-6"
        noValidate
        aria-labelledby={headingId}
        onSubmit={(e) => {
          e.preventDefault();
          onSave();
        }}
      >
        <Group title={copy.title}>
          <Switch
            label={copy.enabled.label}
            hint={copy.enabled.hint}
            checked={sw.checked}
            disabled={sw.disabled}
            describedBy={pointsOff ? pointsHintId : undefined}
            onChange={(v) => onChange("enabled", v)}
          />
          {pointsOff && (
            <p
              id={pointsHintId}
              className="flex flex-wrap items-center gap-x-3 text-label text-text-secondary"
            >
              <span>{copy.pointsOff.hint}</span>
              <Link href={POINTS_PATH} className={LINK}>
                {copy.pointsOff.link}
              </Link>
            </p>
          )}
        </Group>
        <Group title={copy.stakes}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <NumberField
              label={copy.maxStake.label}
              hint={copy.maxStake.hint}
              value={form.draft.maxStake}
              error={errors.maxStake}
              disabled={saving}
              onChange={(t) => onChange("maxStake", t)}
            />
            <NumberField
              label={copy.dailyCap.label}
              hint={copy.dailyCap.hint}
              value={form.draft.dailyStakeCap}
              error={errors.dailyStakeCap}
              disabled={saving}
              onChange={(t) => onChange("dailyStakeCap", t)}
            />
          </div>
        </Group>
        <div className="flex flex-wrap items-center justify-between gap-4">
          {alert ? (
            <p role="alert" className="text-label font-semibold text-danger">
              {apiErrorMessage(form.errorCode ?? "internal")}
            </p>
          ) : (
            <p role="status" className="text-label text-text-secondary">
              {form.status === "saved" ? copy.saved : ""}
            </p>
          )}
          <Button
            type="submit"
            disabled={!isDirty(form) || !settingsFromDraft(form) || saving}
            aria-busy={saving}
          >
            {saving ? copy.saving : copy.save}
          </Button>
        </div>
      </form>
    </Card>
  );
}

function Arenas({ arenas }: { arenas: PetBattleArena[] }) {
  const headingId = useId();
  const open = arenas.filter((a) => !a.roomDisabled).map((a) => a.roomCode);
  const closed = arenas.filter((a) => a.roomDisabled).map((a) => a.roomCode);
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 rounded-lg bg-canvas p-4">
      <h3 id={headingId} className="text-subtitle text-text-primary">
        {copy.arenas.heading}
      </h3>
      <div className="flex flex-col gap-1 text-label break-words text-text-primary">
        {open.length > 0 && <p>{copy.arenas.open(open)}</p>}
        {closed.length > 0 && <p className="text-text-secondary">{copy.arenas.closed(closed)}</p>}
        {open.length === 0 && (
          <>
            <p>{closed.length > 0 ? copy.arenas.allClosed : copy.arenas.none}</p>
            <Link href={ROOMS_PATH} className={LINK}>
              {copy.arenas.roomsLink}
            </Link>
          </>
        )}
      </div>
    </section>
  );
}
