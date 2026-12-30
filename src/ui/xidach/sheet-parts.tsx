import type { EndedReason } from "@/lib/xidach/sheet";
import { Button } from "../Button";
import { xidachHandNames, xidachSheetCopy } from "../copy/xidach";
import type { ViewParts } from "../pet-battle/StakeViews";

/* The pieces the xì dách sheets share (GAM-16). */

const copy = xidachSheetCopy;

const takeFocus = (el: HTMLInputElement | null) => el?.setAttribute("autofocus", "");

/**
 * A whole-number field. An error is announced and linked; `readOnly` while the values are those of a sent request.
 * `first` takes the focus when its sheet shows.
 */
export function NumberField(p: {
  id: string;
  label: string;
  value: string;
  onChange: (text: string) => void;
  error?: string | null;
  hint?: string | null;
  readOnly?: boolean;
  first?: boolean;
}) {
  const described = [p.hint && `${p.id}-hint`, p.error && `${p.id}-error`].filter(Boolean);
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={p.id} className="text-label text-text-primary">
        {p.label}
      </label>
      <input
        id={p.id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={p.value}
        readOnly={p.readOnly}
        data-xidach-first={p.first ? "" : undefined}
        // React renders no `autofocus` attribute, and `showModal` looks for one.
        ref={p.first ? takeFocus : undefined}
        onChange={(e) => p.onChange(e.target.value)}
        aria-invalid={p.error ? true : undefined}
        aria-describedby={described.length > 0 ? described.join(" ") : undefined}
        className={`min-h-control w-full min-w-0 rounded-lg border px-3 text-body focus-visible:outline-2 focus-visible:outline-focus ${p.error ? "border-danger" : "border-border"} ${p.readOnly ? "bg-canvas text-text-secondary" : "bg-surface text-text-primary"}`}
      />
      {p.hint && (
        <p id={`${p.id}-hint`} className="text-caption text-text-secondary">
          {p.hint}
        </p>
      )}
      {p.error && (
        <p id={`${p.id}-error`} role="alert" className="text-caption text-danger">
          {p.error}
        </p>
      )}
    </div>
  );
}

export function FunLine() {
  return <p className="text-caption text-text-secondary">{copy.fun}</p>;
}

export function Alert({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p role="alert" className="text-label text-danger">
      {text}
    </p>
  );
}

export function HandName({ hand }: { hand: keyof typeof xidachHandNames }) {
  return <span lang="vi">{xidachHandNames[hand]}</span>;
}

/** `quiet`: the panel's host says the reason from a region that was there before. */
export function endedView(p: {
  reason: EndedReason;
  onClose: () => void;
  quiet?: boolean;
}): ViewParts {
  return {
    body: (
      <p role={p.quiet ? undefined : "status"} className="text-body text-text-primary">
        {copy.ended[p.reason]}
      </p>
    ),
    footer: (
      <Button variant="pixel" data-xidach-first="" onClick={p.onClose}>
        {copy.done}
      </Button>
    ),
  };
}

export function loadingView(p: { failed: boolean; onRetry: () => void }): ViewParts {
  return {
    body: p.failed ? (
      <>
        <Alert text={copy.loadFailed} />
        <Button variant="tonal" onClick={p.onRetry} className="self-start">
          {copy.retry}
        </Button>
      </>
    ) : (
      <p role="status" className="text-body text-text-secondary">
        {copy.loading}
      </p>
    ),
  };
}
