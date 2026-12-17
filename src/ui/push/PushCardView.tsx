import { Button } from "../Button";
import { pushCopy } from "../copy/push";
import { Icon } from "../Icon";
import { SectionCard } from "../SectionCard";
import type { PushOptIn } from "./usePushOptIn";

/** The Profile push card. Pure view: every status is text; the buttons never submit the surrounding form. */
export function PushCardView({ status, busy, error, turnOn, turnOff, retry }: PushOptIn) {
  if (status === "server_off" || status === "unsupported")
    return (
      <p
        role="status"
        className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning-tint p-3 text-label text-text-primary"
      >
        <Icon name="warning" size={20} className="flex-none text-warning" />
        {pushCopy.status[status]}
      </p>
    );
  return (
    <SectionCard
      headingId="profile-push-heading"
      title={pushCopy.title}
      subtitle={pushCopy.description}
      icon="notifications"
    >
      <div className="flex flex-col gap-3">
        <p className="text-label text-text-primary" role="status">
          {pushCopy.status[status]}
        </p>
        {(status === "off" || status === "on") && (
          <div>
            <Button
              type="button"
              variant={status === "off" ? "filled" : "outlined"}
              disabled={busy}
              onClick={status === "off" ? turnOn : turnOff}
            >
              {busy ? pushCopy.busy : status === "off" ? pushCopy.turnOn : pushCopy.turnOff}
            </Button>
          </div>
        )}
        {status === "key_error" && (
          <div>
            <Button type="button" variant="outlined" onClick={retry}>
              {pushCopy.retry}
            </Button>
          </div>
        )}
        {error !== null && (
          <p className="text-caption text-danger" role="alert">
            {error}
          </p>
        )}
        <p className="text-caption text-text-secondary">{pushCopy.privacy}</p>
      </div>
    </SectionCard>
  );
}
