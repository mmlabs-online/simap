import type { ReactNode, Ref } from "react";
import type { FeltTone } from "@/lib/xidach/look";
import { IconButton } from "../Button";
import { xidachPlayCopy, xidachSheetCopy } from "../copy/xidach";
import { FELT_ICON, feltClass, TimerPill } from "./Felt";
import { panelKey } from "./panel-rules";

const copy = xidachSheetCopy.panel;

/**
 * An own round on a wide screen (GAM-16): not a dialog, in the lower right corner of the map, above the lightbulb and
 * the zoom. The header and footer stay, the body scrolls. The heights leave the table button, the volume and, with its
 * queue button, the music free; on a low window the 196 px minimum wins.
 */
export function XidachPanel(p: {
  ref?: Ref<HTMLElement>;
  heading: ReactNode;
  /** The felt behind the top; null = the plain title row. */
  tone: FeltTone | null;
  /** Seen in place of the heading, which then names the content unseen. */
  lead?: ReactNode;
  /** More on the felt; a folded panel has none. */
  header?: ReactNode;
  /** The last seconds of the viewer's turn. */
  last?: boolean;
  /** The countdown of the header; null = none here. */
  seconds: number | null;
  /** null = this view does not fold. */
  folded: boolean | null;
  onFold: (folded: boolean) => void;
  onClose: () => void;
  /** X cancels the round. */
  closeCancels: boolean;
  /** Whether the focus is in the panel. */
  onInside: (inside: boolean) => void;
  body: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <section
      ref={p.ref}
      tabIndex={-1}
      aria-label={copy.name(xidachSheetCopy.chip.game)}
      data-xidach-panel=""
      onFocus={() => p.onInside(true)}
      // A removed control sends no blur, so the focus still counts as inside then.
      onBlur={(e) => p.onInside(e.currentTarget.contains(document.activeElement))}
      onKeyDown={(e) => panelKey(e, p.onClose)}
      className="absolute right-3 bottom-18 z-10 flex max-h-[max(--spacing(49),min(--spacing(110),100%_-_--spacing(54)))] w-[min(--spacing(90),100%_-_--spacing(6))] flex-col overflow-hidden rounded-2xl border border-border bg-surface text-text-primary shadow-dialog outline-none! [body:has([data-map-lounge-queue])_&]:max-h-[max(--spacing(49),min(--spacing(110),100%_-_--spacing(66)))]"
    >
      {/* One shape with and without the felt, so a focused button stays through a change of view. */}
      <div className={p.tone ? feltClass(p.tone) : "flex-none"}>
        <div
          className={`flex flex-wrap items-center justify-end pl-4 ${p.tone ? `gap-0 pt-1 pr-2 ${p.folded || !p.header ? "pb-1" : ""}` : "gap-1 pr-1"}`}
        >
          <h2
            className={
              p.lead
                ? "sr-only"
                : `min-w-20 flex-1 ${p.tone ? "text-body font-bold" : "text-label font-semibold text-text-primary"}`
            }
          >
            {p.heading}
          </h2>
          {p.lead && <div className="flex min-w-0 flex-1 items-center">{p.lead}</div>}
          {p.seconds !== null &&
            (p.tone ? (
              <TimerPill seconds={p.seconds} last={p.last === true} />
            ) : (
              <p role="timer" className="flex-none text-label text-text-primary tabular-nums">
                {xidachPlayCopy.timeLeft(p.seconds)}
              </p>
            ))}
          {p.folded !== null && (
            <IconButton
              icon="expand_more"
              label={p.folded ? copy.unfold : copy.fold}
              aria-expanded={!p.folded}
              onClick={() => p.onFold(!p.folded)}
              className={`${p.folded ? "rotate-180" : ""} ${p.tone ? FELT_ICON : ""}`}
            />
          )}
          <IconButton
            icon="close"
            label={p.closeCancels ? copy.cancelClose : xidachSheetCopy.close}
            onClick={p.onClose}
            className={p.tone ? FELT_ICON : ""}
          />
        </div>
        {p.header && !p.folded && <div className="px-4 pb-3 short:pb-2">{p.header}</div>}
      </div>
      {p.body && (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3">{p.body}</div>
      )}
      {p.footer && (
        <div className="flex flex-none flex-col gap-2 border-t border-border px-4 py-2 short:gap-1 short:py-1 empty:hidden">
          {p.footer}
        </div>
      )}
    </section>
  );
}
