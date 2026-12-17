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
  intervalHint,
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
    const touched =
      key === "drawInterval"
        ? d.intervalHours !== saved.intervalHours || d.intervalMinutes !== saved.intervalMinutes
        : d[key] !== saved[key];
    if (touched) errors[key] = all[key];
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
            <IntervalFields
              draft={d}
              error={errors.drawInterval}
              disabled={saving}
              onChange={onChange}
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

function IntervalFields(props: {
  draft: GamingDraft;
  error: string | undefined;
  disabled: boolean;
  onChange: <K extends keyof GamingDraft>(key: K, value: GamingDraft[K]) => void;
}) {
  const hintId = useId();
  const errorId = useId();
  const hint = intervalHint(props.draft);
  const described = [hint ? hintId : "", props.error ? errorId : ""].filter(Boolean).join(" ");
  return (
    <fieldset className="flex min-w-0 flex-col gap-1 border-0 p-0">
      <legend className="mb-1 text-label font-semibold text-text-primary">
        {gamingCopy.interval.label}
      </legend>
      <div className="grid grid-cols-2 gap-3">
        <NumberField
          label={gamingCopy.interval.hours}
          value={props.draft.intervalHours}
          error={undefined}
          disabled={props.disabled}
          describedBy={described || undefined}
          onChange={(t) => props.onChange("intervalHours", t)}
        />
        <NumberField
          label={gamingCopy.interval.minutes}
          value={props.draft.intervalMinutes}
          error={undefined}
          disabled={props.disabled}
          describedBy={described || undefined}
          onChange={(t) => props.onChange("intervalMinutes", t)}
        />
      </div>
      {hint && (
        <p id={hintId} className="flex flex-col text-label text-text-secondary">
          <span>
            {hint.closeSeconds === 10
              ? gamingCopy.interval.closeShort
              : gamingCopy.interval.closeLong}
          </span>
          {hint.notifyNote && <span>{gamingCopy.interval.notifyNote}</span>}
        </p>
      )}
      {props.error && (
        <p id={errorId} className="text-label font-semibold text-danger">
          {props.error}
        </p>
      )}
    </fieldset>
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
