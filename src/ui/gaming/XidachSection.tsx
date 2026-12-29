import Link from "next/link";
import { useId } from "react";
import { POINTS_PATH } from "@/lib/nav";
import { OFFERED_XIDACH_TABLE, XIDACH_LARGE_KEY } from "@/lib/sprites/xidach";
import type { XidachTable } from "@/lib/xidach/settings";
import { apiErrorMessage } from "../copy/api";
import { xidachSettingsCopy as copy } from "../copy/xidach";
import { Button } from "../Button";
import { Card } from "../Card";
import { Switch } from "../points/PointsSettingsView";
import { isDirty, switchState, type XidachForm } from "./xidach-state";

export type XidachSectionProps = {
  form: XidachForm;
  onChange: (enabled: boolean) => void;
  onSave: () => void;
  /** The table an Admin can place; the hint for the old one shows only when that is the large set. */
  offered?: string;
};

const ROOMS_PATH = "/rooms";
const LINK = "text-label font-semibold text-text-primary underline";

/** The Xì dách card on the Gaming page: where the tables are, then the switch (GAM-13). Pure. */
export function XidachSection({
  form,
  onChange,
  onSave,
  offered = OFFERED_XIDACH_TABLE,
}: XidachSectionProps) {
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
      <Tables tables={form.saved.tables} hint={offered === XIDACH_LARGE_KEY} />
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

function Tables({ tables, hint }: { tables: XidachTable[]; hint: boolean }) {
  const headingId = useId();
  const open = tables.filter((t) => !t.roomDisabled).map((t) => t.roomCode);
  const closed = tables.filter((t) => t.roomDisabled).map((t) => t.roomCode);
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 rounded-lg bg-canvas p-4">
      <h3 id={headingId} className="text-subtitle text-text-primary">
        {copy.tables.heading}
      </h3>
      <div className="flex flex-col gap-1 text-label break-words text-text-primary">
        {open.length > 0 && <p>{copy.tables.open(open)}</p>}
        {closed.length > 0 && <p className="text-text-secondary">{copy.tables.closed(closed)}</p>}
        {hint &&
          tables
            .filter((t) => t.small)
            .map((t) => (
              <p key={t.roomCode} className="font-semibold">
                {copy.tables.small(t.roomCode)}
              </p>
            ))}
        {open.length === 0 && (
          <>
            <p>{closed.length > 0 ? copy.tables.allClosed : copy.tables.none}</p>
            <Link href={ROOMS_PATH} className={LINK}>
              {copy.tables.roomsLink}
            </Link>
          </>
        )}
      </div>
    </section>
  );
}
