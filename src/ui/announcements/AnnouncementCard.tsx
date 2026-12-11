import { formatAnnouncementBody } from "@/lib/announcements/format-body";
import { Button, IconButton } from "../Button";
import { announcementsCopy } from "../copy/announcements";
import { AnnouncementBody } from "./AnnouncementBody";
import { OfficeScene } from "./OfficeScene";

const copy = announcementsCopy.popup;

/** "simap 1.4 is here" -> the last word gets the serif accent; a one-word title stays plain. */
function splitAccent(title: string): [string, string] | null {
  const m = /^(.*\S\s+)(\S+)$/s.exec(title.trim());
  return m && m[1] && m[2] ? [m[1], m[2]] : null;
}

/**
 * The "What's new" card (NTF-02, design A "office notice board"): shared by the auto popup, the help-entry dialog and
 * the admin preview. Presentational: without `onClose` there is no x and no "Got it" (preview). Not a landmark, not an
 * alert. `showReadAgain` shows the "Help -> What's new" footer hint (only with `onClose`).
 */
export function AnnouncementCard({
  title,
  versionLabel,
  body,
  titleId,
  onClose,
  showReadAgain = true,
}: {
  title: string;
  versionLabel: string | null;
  body: string;
  titleId?: string;
  onClose?: () => void;
  showReadAgain?: boolean;
}) {
  const accent = splitAccent(title);
  return (
    <div className="aw-card relative flex max-h-[inherit] min-h-0 flex-col">
      {onClose && (
        <div className="absolute right-2.5 top-2.5 z-10 rounded-lg bg-surface/85">
          <IconButton icon="close" label={copy.close} onClick={onClose} />
        </div>
      )}
      <div className="shrink-0">
        <OfficeScene />
      </div>
      <div className="flex shrink-0 items-center gap-2 border-y border-divider bg-tile px-5 py-2 text-caption font-semibold uppercase tracking-wide text-text-pixel">
        <span className="aw-strip-mark" aria-hidden="true" />
        <span>{copy.label}</span>
        <span className="flex-1" />
        {versionLabel && (
          <span
            title={copy.version(versionLabel)}
            className="bg-cream px-2 font-mono text-caption normal-case tracking-normal text-text-pixel wn-chip"
          >
            {versionLabel}
          </span>
        )}
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 pb-2 pt-4">
        <h2
          id={titleId}
          className="wn-title text-subtitle font-semibold text-text-pixel [overflow-wrap:anywhere]"
        >
          {accent ? (
            <>
              {accent[0]}
              <span className="aw-serif">{accent[1]}</span>
            </>
          ) : (
            title
          )}
        </h2>
        <div className="break-words">
          <AnnouncementBody
            blocks={formatAnnouncementBody(body)}
            className="wn-notes text-label text-text-pixel"
          />
        </div>
      </div>
      {onClose ? (
        <div className="flex shrink-0 items-center justify-between gap-3 px-5 pb-5 pt-3">
          {showReadAgain ? (
            <span className="text-caption text-text-secondary">{copy.readAgain}</span>
          ) : (
            <span />
          )}
          <Button variant="pixel" onClick={onClose}>
            {copy.ok}
          </Button>
        </div>
      ) : (
        <div className="h-3 shrink-0" />
      )}
    </div>
  );
}
