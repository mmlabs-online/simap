import { Button } from "../Button";
import { Card } from "../Card";
import { apiErrorMessage } from "../copy/api";
import { maintenanceCopy as copy } from "../copy/maintenance";

export type MaintenanceViewState =
  | { status: "loading" }
  | { status: "error"; errorCode: string }
  | {
      status: "ready";
      enabled: boolean;
      busy: boolean;
      /** A save whose result could not be read back: neither "on" nor "off" is shown. */
      unconfirmed: boolean;
      errorCode: string | null;
      /** The finished change, for the live region. */
      done: "on" | "off" | null;
    };

export type MaintenanceSettingsViewProps = {
  access: "ok" | "forbidden";
  state: MaintenanceViewState;
  onRetry: () => void;
  onTurnOn: () => void;
  onTurnOff: () => void;
  onCheckAgain: () => void;
};

/** The Maintenance page body. Pure: data and handlers come from props. */
export function MaintenanceSettingsView(props: MaintenanceSettingsViewProps) {
  return (
    <div className="page-content flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-display text-text-primary">{copy.title}</h1>
        <p className="text-body text-text-secondary">{copy.lead}</p>
      </div>
      {props.access === "forbidden" ? (
        <Card className="px-6 py-12 text-center">
          <p role="alert" className="text-label text-text-secondary">
            {copy.noAccess}
          </p>
        </Card>
      ) : (
        <Body {...props} />
      )}
    </div>
  );
}

function Body(props: MaintenanceSettingsViewProps) {
  const { state } = props;
  if (state.status === "loading") {
    return (
      <Card className="max-w-3xl p-6">
        <p aria-busy="true" className="text-label text-text-secondary">
          {copy.loading}
        </p>
      </Card>
    );
  }
  if (state.status === "error") {
    return (
      <Card className="flex max-w-3xl flex-col items-start gap-4 p-6">
        <p role="alert" className="text-label font-semibold text-danger">
          {apiErrorMessage(state.errorCode)}
        </p>
        <Button variant="tonal" onClick={props.onRetry}>
          {copy.retry}
        </Button>
      </Card>
    );
  }
  const { enabled, busy, unconfirmed, errorCode, done } = state;
  const action = unconfirmed
    ? { label: copy.checkAgain, busyLabel: copy.checking, run: props.onCheckAgain }
    : enabled
      ? { label: copy.turnOff, busyLabel: copy.saving, run: props.onTurnOff }
      : { label: copy.turnOn, busyLabel: copy.saving, run: props.onTurnOn };
  return (
    <Card className="flex max-w-3xl flex-col items-start gap-4 p-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-subtitle text-text-primary">
          {unconfirmed ? copy.stateUnknown : enabled ? copy.stateOn : copy.stateOff}
        </h2>
        {!unconfirmed && (
          <p className="text-label text-text-secondary">{enabled ? copy.hintOn : copy.hintOff}</p>
        )}
      </div>
      {unconfirmed && (
        <p role="alert" className="text-label font-semibold text-danger">
          {copy.unconfirmed}
        </p>
      )}
      {errorCode !== null && (
        <p role="alert" className="text-label font-semibold text-danger">
          {apiErrorMessage(errorCode)}
        </p>
      )}
      {/* One button that stays mounted, and `aria-disabled` rather than `disabled`, so keyboard focus is kept. */}
      <Button
        variant={enabled || unconfirmed ? "tonal" : "filled"}
        aria-disabled={busy}
        aria-busy={busy}
        className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
        onClick={action.run}
      >
        {busy ? action.busyLabel : action.label}
      </Button>
      <p role="status" className="text-label text-text-secondary empty:-mt-4">
        {done === "on" ? copy.turnedOn : done === "off" ? copy.turnedOff : ""}
      </p>
    </Card>
  );
}
