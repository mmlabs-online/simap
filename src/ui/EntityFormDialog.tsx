"use client";

import { useEffect, useId, useRef } from "react";
import type { IconName } from "@/lib/icons";
import { Button } from "./Button";
import { kitCopy } from "./copy/kit";
import { Icon } from "./Icon";

/**
 * Reusable create/edit dialog shell on a native `<dialog>` (focus trap, Esc,
 * inert background and focus return come from the browser). Presentation-only:
 * the parent owns form state, submission and validation; this renders the
 * header, the supplied fields, an inline error line and the Cancel/Submit footer.
 */
export function EntityFormDialog({
  open,
  title,
  subtitle,
  submitLabel,
  cancelLabel = kitCopy.cancel,
  submitting = false,
  submittingLabel = kitCopy.saving,
  dismissible = true,
  showCancel = true,
  scrollable = false,
  wide = false,
  submitDisabled = false,
  submitDescribedBy,
  initialFocusRef,
  error,
  onClose,
  onSubmit,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  submitLabel: string;
  cancelLabel?: string;
  submitting?: boolean;
  /** Submit button text while `submitting`. */
  submittingLabel?: string;
  /** `false`: Esc and a press on the scrim do nothing and Cancel is disabled (e.g. while a request is in flight). */
  dismissible?: boolean;
  showCancel?: boolean;
  /** Long forms: the dialog fits the viewport, the fields scroll and the footer stays pinned. */
  scrollable?: boolean;
  /** Wider dialog (`max-w-3xl`), e.g. for a table. */
  wide?: boolean;
  /** Disables the submit button without showing the busy label. */
  submitDisabled?: boolean;
  /** Id of the element that says why the submit button is disabled. */
  submitDescribedBy?: string;
  /** Focused right after `showModal()` (which otherwise focuses the first control). */
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  error?: string | null;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOnScrim = useRef(false);
  const titleId = useId();
  const subtitleId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!open || !el) return;
    const previous = document.activeElement as HTMLElement | null;
    el.showModal();
    initialFocusRef?.current?.focus();
    return () => {
      el.close();
      previous?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={subtitle ? subtitleId : undefined}
      onCancel={(e) => {
        e.preventDefault();
        if (dismissible) onClose();
      }}
      onPointerDown={(e) => {
        pressedOnScrim.current = e.target === e.currentTarget;
      }}
      onPointerUp={(e) => {
        if (dismissible && pressedOnScrim.current && e.target === e.currentTarget) onClose();
        pressedOnScrim.current = false;
      }}
      className={`m-auto w-[calc(100%_-_2*var(--space-5))] ${wide ? "max-w-3xl" : "max-w-md"} overflow-hidden rounded-2xl bg-surface p-0 text-text-primary shadow-dialog${
        scrollable ? " max-h-[calc(100dvh_-_2*var(--space-5))]" : ""
      }`}
      style={{ animation: "popin var(--duration-ui) ease-out" }}
    >
      <div className={`flex flex-col${scrollable ? " max-h-[inherit]" : ""}`}>
        <div className="flex-none px-6 pt-6 pb-3">
          <h2 id={titleId} className="text-subtitle text-text-primary">
            {title}
          </h2>
          {subtitle && (
            <p id={subtitleId} className="mt-1 text-label font-normal text-text-secondary">
              {subtitle}
            </p>
          )}
        </div>

        <form
          onSubmit={onSubmit}
          className={`flex flex-col gap-3 px-6 pb-2${scrollable ? " min-h-0 flex-1 overflow-y-auto" : ""}`}
        >
          {children}

          {error && (
            <div role="alert" className="px-1 text-label text-danger">
              {error}
            </div>
          )}

          <div
            className={`flex justify-end gap-2 pt-3 pb-4${
              scrollable ? " sticky bottom-0 border-t border-divider bg-surface" : ""
            }`}
          >
            {showCancel && (
              <Button variant="tonal" onClick={onClose} disabled={!dismissible}>
                {cancelLabel}
              </Button>
            )}
            <Button
              type="submit"
              disabled={submitting || submitDisabled}
              aria-describedby={submitDescribedBy}
            >
              {submitting ? submittingLabel : submitLabel}
            </Button>
          </div>
        </form>
      </div>
    </dialog>
  );
}

const FIELD_BOX =
  "field-box group flex min-h-control items-center gap-2 rounded-lg border border-border-strong bg-surface px-3 transition-[color,background-color,border-color,box-shadow,transform] duration-(--duration-ui) ease-out";
const FIELD_CAPTION = "text-label text-text-primary";

/** Labelled text input. The wrapping `<label>` associates the caption with the input. */
export function DialogField({
  label,
  icon,
  ...rest
}: { label: string; icon: IconName } & React.ComponentPropsWithRef<"input">) {
  return (
    <label className="flex flex-col gap-1">
      <span className={FIELD_CAPTION}>{label}</span>
      <span className={FIELD_BOX}>
        <Icon name={icon} size={18} className="text-text-secondary" />
        <input
          className="flex-1 min-w-0 bg-transparent outline-none text-label text-text-primary placeholder:text-text-secondary disabled:cursor-not-allowed disabled:opacity-50"
          {...rest}
        />
      </span>
    </label>
  );
}

/** Labelled select mirroring `DialogField`, for enum-ish fields. */
export function DialogSelect({
  label,
  icon,
  children,
  ...rest
}: { label: string; icon: IconName } & React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <label className="flex flex-col gap-1">
      <span className={FIELD_CAPTION}>{label}</span>
      <span className={FIELD_BOX}>
        <Icon name={icon} size={18} className="text-text-secondary" />
        <select
          className="flex-1 min-w-0 bg-transparent outline-none text-label text-text-primary placeholder:text-text-secondary disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          {...rest}
        >
          {children}
        </select>
      </span>
    </label>
  );
}

/** Labelled multi-line text field mirroring `DialogField`. */
export function DialogTextarea({
  label,
  ...rest
}: { label: string } & React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <label className="flex flex-col gap-1">
      <span className={FIELD_CAPTION}>{label}</span>
      <span className={`${FIELD_BOX} items-start py-2`}>
        <textarea
          className="flex-1 min-w-0 resize-y bg-transparent outline-none text-label text-text-primary placeholder:text-text-secondary disabled:cursor-not-allowed disabled:opacity-50"
          {...rest}
        />
      </span>
    </label>
  );
}

/** Checkbox with a wrapping label; the whole row is a 44 px target. */
export function DialogCheckbox({
  label,
  ...rest
}: { label: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">) {
  return (
    <label className="flex min-h-control cursor-pointer items-center gap-3 text-label text-text-primary">
      <input
        type="checkbox"
        className="size-5 flex-none cursor-pointer accent-workspace-action"
        {...rest}
      />
      <span>{label}</span>
    </label>
  );
}
