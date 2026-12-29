import Link from "next/link";
import { useId } from "react";
import { POINTS_PATH } from "@/lib/nav";
import { TUG_OPPONENTS } from "@/lib/tug/rules";
import type { TugRoom, TugSettingsView } from "@/lib/tug/settings";
import { apiErrorMessage } from "../copy/api";
import { cookies } from "../copy/cookies";
import { tugSettingsCopy as copy, tugOpponentNames } from "../copy/tug";
import { Button } from "../Button";
import { Card } from "../Card";
import { Switch } from "../points/PointsSettingsView";
import { isDirty, switchState, type SwitchForm } from "./xidach-state";

export type TugSectionProps = {
  form: SwitchForm<TugSettingsView>;
  onChange: (enabled: boolean) => void;
  onSave: () => void;
};

const ROOMS_PATH = "/rooms";
const LINK = "text-label font-semibold text-text-primary underline";

/** The Tug-of-war card on the Gaming page: the fixed fee and rewards, where the machines are, then the switch (GAM-18). Pure. */
export function TugSection({ form, onChange, onSave }: TugSectionProps) {
  const saving = form.status === "saving";
  const headingId = useId();
  const pointsHintId = useId();
  const eventId = useId();
  const sw = switchState(form);
  const pointsOff = !form.saved.pointsOn;
  const describedBy = [pointsOff && pointsHintId, form.saved.eventRunning && eventId]
    .filter(Boolean)
    .join(" ");

  return (
    <Card className="flex max-w-3xl flex-col gap-6 p-6">
      <div className="flex flex-col gap-1">
        <h2 id={headingId} className="text-title text-text-primary">
          {copy.title}
        </h2>
        <p className="text-body text-text-secondary">{copy.lead}</p>
      </div>
      <Rewards />
      <Rooms rooms={form.saved.rooms} />
      {form.saved.eventRunning && (
        <p id={eventId} className="text-label font-semibold text-text-primary">
          {copy.eventRunning}
        </p>
      )}
      <form
        className="flex flex-col gap-6"
        noValidate
        aria-labelledby={headingId}
        onSubmit={(e) => {
          e.preventDefault();
          onSave();
        }}
      >
        <div className="flex flex-col gap-2">
          <Switch
            label={copy.enabled.label}
            hint={copy.enabled.hint}
            checked={sw.checked}
            disabled={sw.disabled}
            describedBy={describedBy || undefined}
            onChange={onChange}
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
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4">
          {form.status === "error" ? (
            <p role="alert" className="text-label font-semibold text-danger">
              {apiErrorMessage(form.errorCode ?? "internal")}
            </p>
          ) : (
            <p role="status" className="text-label text-text-secondary">
              {form.status === "saved" ? copy.saved : ""}
            </p>
          )}
          <Button type="submit" disabled={!isDirty(form) || saving} aria-busy={saving}>
            {saving ? copy.saving : copy.save}
          </Button>
        </div>
      </form>
    </Card>
  );
}

/** Fixed values (OQ-387), shown only. */
function Rewards() {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <p className="text-label text-text-primary">{copy.fee}</p>
      <h3 id={headingId} className="text-subtitle text-text-primary">
        {copy.rewards.heading}
      </h3>
      <dl className="flex max-w-xs flex-col gap-1 text-label text-text-primary">
        {TUG_OPPONENTS.map((o) => (
          <div key={o.id} className="flex justify-between gap-4">
            <dt>{tugOpponentNames[o.id]}</dt>
            <dd className="tabular-nums">{cookies(o.reward)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Rooms({ rooms }: { rooms: TugRoom[] }) {
  const headingId = useId();
  const named = (disabled: boolean) =>
    rooms
      .filter((r) => r.roomDisabled === disabled)
      .map((r) => ({ code: r.roomCode, machines: r.machines }));
  const open = named(false);
  const closed = named(true);
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 rounded-lg bg-canvas p-4">
      <h3 id={headingId} className="text-subtitle text-text-primary">
        {copy.rooms.heading}
      </h3>
      <div className="flex flex-col gap-1 text-label break-words text-text-primary">
        {open.length > 0 && <p>{copy.rooms.open(open)}</p>}
        {closed.length > 0 && <p className="text-text-secondary">{copy.rooms.closed(closed)}</p>}
        {open.length === 0 && (
          <>
            <p>{closed.length > 0 ? copy.rooms.allClosed : copy.rooms.none}</p>
            <Link href={ROOMS_PATH} className={LINK}>
              {copy.rooms.roomsLink}
            </Link>
          </>
        )}
      </div>
    </section>
  );
}
