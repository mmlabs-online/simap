import { formatAnnouncementBody } from "@/lib/announcements/format-body";
import { Button, IconButton } from "../Button";
import { announcementsCopy } from "../copy/announcements";
import { Icon } from "../Icon";
import { AnnouncementBody } from "./AnnouncementBody";

const copy = announcementsCopy.popup;

/**
 * The "What's new" card (NTF-02): shared by the auto popup, the help-entry dialog and the admin preview.
 * Presentational: without `onClose` there is no × and no "Got it" (preview). Not a landmark, not an alert.
 */
export function AnnouncementCard({
  title,
  versionLabel,
  body,
  titleId,
  onClose,
}: {
  title: string;
  versionLabel: string | null;
  body: string;
  titleId?: string;
  onClose?: () => void;
}) {
  return (
    <div className="relative flex max-h-[inherit] min-h-0 flex-col gap-3 px-6 py-6 text-text-primary">
      {onClose && (
        <div className="absolute right-2 top-2">
          <IconButton icon="close" label={copy.close} onClick={onClose} />
        </div>
      )}
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-info-tint">
          <Icon name="auto_awesome" size={24} className="text-info" />
        </span>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span className="text-caption font-semibold">{copy.label}</span>
          {versionLabel && (
            <span
              title={copy.version(versionLabel)}
              className="rounded-sm border border-info/40 px-2 font-mono text-caption"
            >
              {versionLabel}
            </span>
          )}
        </div>
        <h2
          id={titleId}
          className="text-subtitle font-bold text-text-primary [overflow-wrap:anywhere]"
        >
          {title}
        </h2>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto break-words">
        <AnnouncementBody blocks={formatAnnouncementBody(body)} className="text-label" />
      </div>
      {onClose && (
        <Button onClick={onClose} fullWidth>
          {copy.ok}
        </Button>
      )}
    </div>
  );
}
