"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { reportCopy } from "./copy/report";
import { announcementsCopy } from "./copy/announcements";
import { shellCopy } from "./copy/shell";
import { Icon } from "./Icon";

const PILL =
  "inline-flex h-12 items-center gap-3 rounded-full border bg-surface pl-4 pr-1 text-label shadow-card whitespace-nowrap";
const ACTION =
  `${PILL} state-layer border-border text-text-primary no-underline cursor-pointer enabled:hover:border-border-strong hover:border-border-strong ` +
  "aria-[current=page]:font-semibold disabled:cursor-not-allowed disabled:opacity-50";
const CHIP = "inline-flex size-9 flex-none items-center justify-center rounded-full";

/**
 * Floating help button, bottom right on every signed-in page: opens a stack of pills (release version, Credits link,
 * "Report a problem") above it. Below md it sits above the bottom bar, and above the floating check-in button
 * on the check-in view. Disclosure pattern: Esc, an outside click or navigation closes it.
 */
export function HelpFab({
  version,
  pathname,
  onReport,
  onWhatsNew,
  initialOpen = false,
}: {
  version: string;
  pathname: string;
  /** Opens the "Report a problem" dialog (SYS-05); the entry is disabled without it. */
  onReport?: () => void;
  /** Opens the current announcement in a dialog (NTF-02); the entry is hidden without it. */
  onWhatsNew?: () => void;
  /** Tests only: render with the panel open. */
  initialOpen?: boolean;
}) {
  const [open, setOpen] = useState(initialOpen);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const label = open ? shellCopy.help.close : shellCopy.help.open;
  return (
    <div
      ref={root}
      data-slot="help-fab"
      className="fixed right-4 z-30 flex flex-col items-end gap-3 bottom-[calc(--spacing(20)+env(safe-area-inset-bottom))] max-md:[body:has([data-slot=checkin-button])_&]:bottom-[calc(--spacing(36)+env(safe-area-inset-bottom))] md:right-6 md:bottom-6 [body:has([data-slot=save-bar])_&]:bottom-[calc(--spacing(48)+env(safe-area-inset-bottom))] md:[body:has([data-slot=save-bar])_&]:bottom-24"
    >
      {open && (
        <div id={panelId} className="flex flex-col items-end gap-3">
          <p
            title={shellCopy.help.version(version)}
            className={`${PILL} border-success/30 bg-success-tint text-text-primary`}
          >
            <span aria-hidden="true" className="size-2 flex-none rounded-full bg-success" />
            <span>
              {shellCopy.help.versionLabel}{" "}
              <span className="font-mono font-semibold">{version}</span>
            </span>
            <span className={`${CHIP} bg-success/15 text-success`}>
              <Icon name="info" size={20} />
            </span>
          </p>
          {onWhatsNew && (
            <button
              type="button"
              className={ACTION}
              onClick={() => {
                setOpen(false);
                onWhatsNew();
              }}
            >
              {announcementsCopy.help.entry}
              <span className={`${CHIP} bg-info/15 text-info`}>
                <Icon name="auto_awesome" size={20} />
              </span>
            </button>
          )}
          <Link
            href="/credits"
            aria-current={pathname === "/credits" ? "page" : undefined}
            className={ACTION}
            onClick={() => setOpen(false)}
          >
            {shellCopy.help.credits}
            <span className={`${CHIP} bg-info/15 text-info`}>
              <Icon name="description" size={20} />
            </span>
          </Link>
          <button
            type="button"
            className={ACTION}
            disabled={!onReport}
            onClick={() => {
              setOpen(false);
              onReport?.();
            }}
          >
            {reportCopy.open}
            <span className={`${CHIP} bg-danger/15 text-danger`}>
              <Icon name="bug_report" size={20} />
            </span>
          </button>
        </div>
      )}
      <button
        ref={trigger}
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((o) => !o)}
        className="state-layer inline-flex size-11 flex-none cursor-pointer items-center justify-center rounded-full bg-text-primary text-surface shadow-dialog transition-transform duration-(--duration-ui) ease-out active:scale-95"
      >
        <Icon name={open ? "close" : "question_mark"} size={22} />
      </button>
    </div>
  );
}
