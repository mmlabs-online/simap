import Link from "next/link";
import { useId } from "react";
import { checkinTime } from "@/lib/presence/whos-here";
import { expectedCookiesPerTicket } from "@/lib/lottery/two-digit";
import { LOTTERY_MAX_TICKETS_PER_MEMBER } from "@/lib/lottery/types";
import { POINTS_PATH } from "@/lib/nav";
import { apiErrorMessage } from "../copy/api";
import { cookies } from "../copy/cookies";
import { gamingCopy } from "../copy/gaming";
import { Button } from "../Button";
import { Card } from "../Card";
import { Group, NumberField, Switch } from "../points/PointsSettingsView";
import {
  intervalOptions,
  isDirty,
  statusKind,
  switchState,
  validateForm,
  formFromSettings,
  type FieldErrors,
  type GamingDraft,
  type GamingForm,
} from "./gaming-state";

export type SiLoteriSectionProps = {
  form: GamingForm;
  onChange: <K extends keyof GamingDraft>(key: K, value: GamingDraft[K]) => void;
  onSave: () => void;
};

const ROOMS_PATH = "/rooms";
const LINK = "text-label font-semibold text-text-primary underline";

/** The SiLoteri card on the Gaming page: status block, then the settings form (GAM-01). Pure. */
export function SiLoteriSection({ form, onChange, onSave }: SiLoteriSectionProps) {
  const d = form.draft;
  const saving = form.status === "saving";
  const headingId = useId();
  const pointsHintId = useId();
  const prizeHintId = useId();
  const sw = switchState(form);
  const pointsOff = !form.saved.pointsOn;

  // A client error shows once the field differs from the saved value; a server 422 shows under its field.
  const all = validateForm(d);
  const saved = formFromSettings(form.saved.settings);
  const invalid = Object.keys(all).length > 0;
  const errors: FieldErrors = {};
  for (const key of Object.keys(all) as (keyof FieldErrors)[]) {
    if (d[key] !== saved[key]) errors[key] = all[key];
  }
  if (form.errorField && form.status === "error") {
    errors[form.errorField] = gamingCopy.errors[form.errorField];
  }
  const alert = form.status === "error" && !form.errorField;

  return (
    <Card className="flex max-w-3xl flex-col gap-6 p-6">
      <div className="flex flex-col gap-1">
        <h2 id={headingId} className="text-title text-text-primary">
          {gamingCopy.siloteri.title}
        </h2>
        <p className="text-body text-text-secondary">{gamingCopy.siloteri.lead}</p>
        <p className="text-label text-text-secondary">{gamingCopy.siloteri.fun}</p>
      </div>
      <StatusBlock form={form} />
      <form
        className="flex flex-col gap-6"
        noValidate
        aria-labelledby={headingId}
        onSubmit={(e) => {
          e.preventDefault();
          onSave();
        }}
      >
        <Group title={gamingCopy.siloteri.title}>
          <Switch
            label={gamingCopy.enabled.label}
            hint={gamingCopy.enabled.hint}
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
              <span>{gamingCopy.pointsOff.hint}</span>
              <Link href={POINTS_PATH} className={LINK}>
                {gamingCopy.pointsOff.link}
              </Link>
            </p>
          )}
        </Group>
        <Group title={gamingCopy.sections.draw}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <IntervalField
              value={d.intervalHours}
              error={errors.intervalHours}
              disabled={saving}
              onChange={(h) => onChange("intervalHours", h)}
            />
            <NumberField
              label={gamingCopy.price.label}
              hint={gamingCopy.price.hint}
              value={d.ticketPrice}
              error={errors.ticketPrice}
              disabled={saving}
              onChange={(t) => onChange("ticketPrice", t)}
            />
          </div>
          <p className="text-caption text-text-secondary">
            {gamingCopy.limit(LOTTERY_MAX_TICKETS_PER_MEMBER)}
          </p>
        </Group>
        <Group title={gamingCopy.sections.jackpot}>
          <div className="sm:w-1/2">
            <NumberField
              label={gamingCopy.jackpot.label}
              hint={gamingCopy.jackpot.hint}
              value={d.startingJackpot}
              error={errors.startingJackpot}
              disabled={saving}
              onChange={(t) => onChange("startingJackpot", t)}
            />
          </div>
        </Group>
        <Group title={gamingCopy.sections.twoDigit}>
          <div className="sm:w-1/2">
            <NumberField
              label={gamingCopy.twoDigit.label}
              hint={gamingCopy.twoDigit.hint}
              value={d.twoDigitPrize}
              error={errors.twoDigitPrize}
              disabled={saving}
              describedBy={prizeHintId}
              onChange={(t) => onChange("twoDigitPrize", t)}
            />
          </div>
          {!all.twoDigitPrize && (
            <p id={prizeHintId} className="flex flex-col text-label text-text-secondary">
              {Number(d.twoDigitPrize.trim()) === 0 ? (
                <span>{gamingCopy.twoDigit.none}</span>
              ) : (
                <>
                  <span>
                    {gamingCopy.twoDigit.average(
                      expectedCookiesPerTicket(Number(d.twoDigitPrize.trim())),
                      all.ticketPrice
                        ? form.saved.settings.ticketPrice
                        : Number(d.ticketPrice.trim()),
                    )}
                  </span>
                  <span>{gamingCopy.twoDigit.jackpotExtra}</span>
                </>
              )}
            </p>
          )}
        </Group>
        <Group title={gamingCopy.sections.display}>
          <Switch
            label={gamingCopy.showNames.label}
            hint={gamingCopy.showNames.hint}
            checked={d.showWinnerNames}
            disabled={saving}
            onChange={(v) => onChange("showWinnerNames", v)}
          />
        </Group>
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-4">
            {alert ? (
              <p role="alert" className="text-label font-semibold text-danger">
                {apiErrorMessage(form.errorCode ?? "internal")}
              </p>
            ) : (
              <p role="status" className="text-label text-text-secondary">
                {form.status === "saved" ? gamingCopy.saved : ""}
              </p>
            )}
            <Button type="submit" disabled={!isDirty(form) || invalid || saving} aria-busy={saving}>
              {saving ? gamingCopy.saving : gamingCopy.save}
            </Button>
          </div>
          <p className="text-label text-text-secondary">{gamingCopy.applyNote}</p>
        </div>
      </form>
    </Card>
  );
}

function IntervalField(props: {
  value: number;
  error: string | undefined;
  disabled: boolean;
  onChange: (hours: number) => void;
}) {
  const id = useId();
  const hintId = useId();
  const errorId = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-label font-semibold text-text-primary">
        {gamingCopy.interval.label}
      </label>
      <select
        id={id}
        value={props.value}
        disabled={props.disabled}
        aria-invalid={props.error ? true : undefined}
        aria-describedby={props.error ? `${hintId} ${errorId}` : hintId}
        onChange={(e) => props.onChange(Number(e.target.value))}
        className="min-h-control w-full cursor-pointer rounded-lg border border-border bg-surface px-3 text-label text-text-primary aria-invalid:border-danger"
      >
        {intervalOptions().map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <p id={hintId} className="text-label text-text-secondary">
        {gamingCopy.interval.hint}
      </p>
      {props.error && (
        <p id={errorId} className="text-label font-semibold text-danger">
          {props.error}
        </p>
      )}
    </div>
  );
}

function StatusBlock({ form }: { form: GamingForm }) {
  const view = form.saved;
  const kind = statusKind(view);
  const headingId = useId();
  const time = view.draw ? checkinTime(view.draw.drawAt) : "";
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 rounded-lg bg-canvas p-4">
      <h3 id={headingId} className="text-subtitle text-text-primary">
        {gamingCopy.status.heading}
      </h3>
      {view.draw && kind === "open" && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-label sm:grid-cols-4">
          <Stat
            term={gamingCopy.status.draw(view.draw.drawNo)}
            value={gamingCopy.status.drawsAt(time)}
            wide
          />
          <Stat term={gamingCopy.status.jackpot} value={cookies(view.draw.jackpot)} />
          <Stat term={gamingCopy.status.ticketsSold} value={String(view.draw.ticketsSold)} />
        </dl>
      )}
      {view.draw && kind === "offPending" && (
        <p className="text-label text-text-primary">
          {gamingCopy.status.offPending(view.draw.drawNo, time)}
        </p>
      )}
      {kind === "none" && (
        <p className="text-label text-text-secondary">
          {view.settings.enabled
            ? gamingCopy.status.none
            : `${gamingCopy.status.none} ${gamingCopy.status.noneOff}`}
        </p>
      )}
      {view.kiosk ? (
        <p className="text-label text-text-primary">
          {gamingCopy.status.kiosk(view.kiosk.roomCode)}
          {view.kiosk.roomDisabled && (
            <span className="block text-text-secondary">{gamingCopy.status.kioskClosed}</span>
          )}
        </p>
      ) : (
        <p role="status" className="flex flex-col gap-1 text-label text-text-primary">
          <span>{gamingCopy.status.noKiosk}</span>
          <Link href={ROOMS_PATH} className={LINK}>
            {gamingCopy.status.roomsLink}
          </Link>
        </p>
      )}
    </section>
  );
}

function Stat(props: { term: string; value: string; wide?: boolean }) {
  return (
    <div className={props.wide ? "col-span-2" : undefined}>
      <dt className="text-text-secondary">{props.term}</dt>
      <dd className="m-0 text-text-primary">{props.value}</dd>
    </div>
  );
}
