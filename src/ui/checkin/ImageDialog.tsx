"use client";

import { useEffect, useRef, type RefObject } from "react";
import { Button } from "../Button";
import { chatCopy } from "../copy/chat";

/**
 * A chat image at full size on a native `<dialog>` (focus trap, Escape and inert background from the browser).
 * Escape, Close and a press on the scrim close it; focus returns to the opener. No download or copy control.
 */
export function ImageDialog({
  open,
  src,
  label,
  openerRef,
  onClose,
}: {
  open: boolean;
  src: string;
  /** The accessible name of the image message (name and time). */
  label: string;
  openerRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOnScrim = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!open || !el) return;
    el.showModal();
    el.querySelector("button")?.focus();
    const opener = openerRef.current;
    return () => {
      el.close();
      opener?.focus();
    };
  }, [open, openerRef]);

  if (!open) return null;

  return (
    <dialog
      ref={ref}
      aria-label={label}
      onClick={(e) => {
        // The dialog is rendered inside the message bubble; keep its clicks from reaching the bubble's onClick.
        e.stopPropagation();
      }}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => {
        // The side panel has its own Escape handler; this one belongs to the dialog.
        if (e.key === "Escape") e.stopPropagation();
      }}
      onPointerDown={(e) => {
        pressedOnScrim.current = e.target === e.currentTarget;
      }}
      onPointerUp={(e) => {
        if (pressedOnScrim.current && e.target === e.currentTarget) onClose();
        pressedOnScrim.current = false;
      }}
      className="m-auto max-w-[calc(100vw_-_2*var(--space-5))] overflow-hidden rounded-2xl bg-surface p-0 text-text-primary shadow-dialog"
      style={{ animation: "popin var(--duration-ui) ease-out" }}
    >
      <div className="flex flex-col items-center gap-2 p-2">
        <img
          src={src}
          alt="" // copy-ok: decorative, the dialog carries the name
          draggable={false}
          className="max-h-[calc(100dvh_-_2*var(--space-12))] max-w-[calc(100vw_-_2*var(--space-5))] object-contain"
        />
        <Button variant="tonal" size="sm" icon="close" onClick={onClose}>
          {chatCopy.imageDialogClose}
        </Button>
      </div>
    </dialog>
  );
}
