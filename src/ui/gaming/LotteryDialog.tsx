"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { IconButton } from "../Button";
import { lotteryCopy } from "../copy/lottery";

/**
 * The modal shell of the SiLoteri panel and the Buy sheet (GAM-05): a native dialog opened with `showModal`, closed by
 * Escape or a press on the scrim, with focus returned to the previous element (else the kiosk button). The body
 * scrolls; the optional footer stays in view.
 */
export function LotteryDialog(p: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /** `lg` fits a row of ten balls from `sm` up. */
  size?: "md" | "lg";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOnScrim = useRef(false);
  const titleId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!p.open || !el) return;
    const previous = document.activeElement as HTMLElement | null;
    el.showModal();
    return () => {
      el.close();
      const target =
        previous && previous.isConnected && previous !== document.body
          ? previous
          : document.querySelector<HTMLElement>("[data-map-kiosk]");
      target?.focus?.();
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
      onPointerDown={(e) => {
        pressedOnScrim.current = e.target === e.currentTarget;
      }}
      onPointerUp={(e) => {
        if (pressedOnScrim.current && e.target === e.currentTarget) p.onClose();
        pressedOnScrim.current = false;
      }}
      className={`m-auto max-h-[calc(100dvh_-_2*var(--space-5))] w-[calc(100%_-_2*var(--space-5))] ${p.size === "lg" ? "max-w-lg" : "max-w-md"} overflow-hidden rounded-2xl bg-surface p-0 text-text-primary shadow-dialog`}
      style={{ animation: "popin var(--duration-ui) ease-out" }}
    >
      <div className="flex max-h-[inherit] flex-col">
        <div className="flex flex-none items-center justify-between gap-2 px-6 pt-4 pb-2">
          <h2 id={titleId} className="text-subtitle text-text-primary">
            {p.title}
          </h2>
          <IconButton icon="close" label={lotteryCopy.close} onClick={p.onClose} />
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 pb-6">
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
