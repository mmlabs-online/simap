"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { IconButton } from "../Button";
import { lotteryCopy } from "../copy/lottery";
import { handleDialogClose } from "./dialog-close";

/**
 * Where a closing dialog puts the focus: the element that opened it while that is still there, else the first of
 * `fallback` that matches. A list is tried in its own order (a comma selector would take document order).
 */
export function focusTarget(
  previous: HTMLElement | null,
  fallback: string | readonly string[],
  doc: Pick<Document, "body" | "querySelector">,
): HTMLElement | null {
  if (previous && previous.isConnected && previous !== doc.body) return previous;
  for (const selector of typeof fallback === "string" ? [fallback] : fallback) {
    const found = doc.querySelector<HTMLElement>(selector);
    if (found) return found;
  }
  return null;
}

/**
 * The modal shell of the SiLoteri panel and the Buy sheet (GAM-05): a native dialog opened with `showModal`, closed by
 * Escape or a press on the scrim, with focus returned to the previous element (else the kiosk button). The body
 * scrolls; the optional footer stays in view. The pet battle sheets use the same shell (GAM-09).
 */
export function LotteryDialog(p: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /** `lg` fits a row of ten balls from `sm` up. */
  size?: "md" | "lg";
  closeLabel?: string;
  /** Where focus goes when the element that opened the dialog is gone; a list is tried in order. */
  fallbackFocus?: string | readonly string[];
  /** false = a press beside the dialog does nothing. */
  scrimCloses?: boolean;
  /**
   * The browser closed the dialog although its close was prevented (a second Escape). With this, the dialog is opened
   * again and this runs instead of `onClose`.
   */
  onForcedClose?: (dialog: HTMLDialogElement) => void;
  /**
   * Keys pressed anywhere in the dialog. The dialog's content is then focusable, so a press on an empty part keeps the
   * keys working, and on short screens the footer scrolls with the body.
   */
  onKeyDown?: (e: React.KeyboardEvent) => void;
  /**
   * A header of its own, such as the xì dách felt (GAM-16): `lead` is seen, `aside` sits beside X, `below` follows.
   * The title then names the dialog unseen.
   */
  chrome?: {
    className: string;
    closeClassName: string;
    lead?: ReactNode;
    aside?: ReactNode;
    below?: ReactNode;
  };
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOnScrim = useRef(false);
  const titleId = useId();
  const fallback = p.fallbackFocus ?? "[data-map-kiosk]";
  const fallbackRef = useRef(fallback);
  fallbackRef.current = fallback;

  useEffect(() => {
    const el = ref.current;
    if (!p.open || !el) return;
    const previous = document.activeElement as HTMLElement | null;
    el.showModal();
    return () => {
      el.close();
      focusTarget(previous, fallbackRef.current, document)?.focus?.();
    };
  }, [p.open]);

  if (!p.open) return null;

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        p.onClose();
      }}
      // The browser can close the dialog despite `preventDefault` (a second Escape).
      onClose={(e) => handleDialogClose(e.currentTarget, p.onClose, p.onForcedClose)}
      onPointerDown={(e) => {
        pressedOnScrim.current = e.target === e.currentTarget;
      }}
      onPointerUp={(e) => {
        const onScrim = pressedOnScrim.current && e.target === e.currentTarget;
        if (onScrim && p.scrimCloses !== false) p.onClose();
        pressedOnScrim.current = false;
      }}
      className={`m-auto max-h-[calc(100dvh_-_2*var(--space-5))] w-[calc(100%_-_2*var(--space-5))] ${p.size === "lg" ? "max-w-lg" : "max-w-md"} overflow-hidden rounded-2xl bg-surface p-0 text-text-primary shadow-dialog`}
      style={{ animation: "popin var(--duration-ui) ease-out" }}
    >
      <div
        tabIndex={p.onKeyDown ? -1 : undefined}
        onKeyDown={p.onKeyDown}
        className={`flex max-h-[inherit] flex-col ${p.onKeyDown ? "outline-none tight:overflow-y-auto" : ""}`}
      >
        {p.chrome ? (
          <div className={p.chrome.className}>
            <div className="flex items-center justify-end gap-1 pt-1 pr-2 pl-6">
              <h2 id={titleId} className="sr-only">
                {p.title}
              </h2>
              <div className="flex min-w-0 flex-1 items-center">{p.chrome.lead}</div>
              {p.chrome.aside}
              <IconButton
                icon="close"
                label={p.closeLabel ?? lotteryCopy.close}
                onClick={p.onClose}
                className={p.chrome.closeClassName}
              />
            </div>
            {p.chrome.below}
          </div>
        ) : (
          <div className="flex flex-none items-center justify-between gap-2 px-6 pt-4 pb-2">
            <h2 id={titleId} className="text-subtitle text-text-primary">
              {p.title}
            </h2>
            <IconButton
              icon="close"
              label={p.closeLabel ?? lotteryCopy.close}
              onClick={p.onClose}
            />
          </div>
        )}
        <div
          className={`flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 pb-6 ${p.chrome ? "pt-3 " : ""}${p.onKeyDown ? "tight:flex-none tight:overflow-visible" : ""}`}
        >
          {p.children}
        </div>
        {p.footer && (
          <div className="flex flex-none flex-col gap-2 border-t border-border px-6 py-4">
            {p.footer}
          </div>
        )}
      </div>
    </dialog>
  );
}
