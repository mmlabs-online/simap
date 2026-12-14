"use client";

import { useId, useRef } from "react";
import type { PlanImageMeta } from "@/lib/sprites/layout";
import { PLAN_IMAGE_TYPES, PLAN_OPACITY } from "@/lib/validate/plan-image";
import { Button } from "../Button";
import { EntityFormDialog } from "../EntityFormDialog";
import { planImageCopy } from "../copy/plan-image";

const c = planImageCopy;

export type FloorPlanBusy = "upload" | "remove" | null;

type Props = {
  /** The room's plan image, or null for none. */
  meta: PlanImageMeta | null;
  /** The decoded background: "error" shows the load failure and Retry. */
  image: { status: "none" | "loading" | "ready" | "error"; retry: () => void };
  shown: boolean;
  /** The slider value (0 to 100), ahead of the saved one while a save is pending. */
  opacity: number;
  busy: FloorPlanBusy;
  /** An error message to show inline, or null. */
  error: string | null;
  /** A short confirmation for the polite live region, or null. */
  notice: string | null;
  confirmRemove: boolean;
  onPick: (file: File) => void;
  onOpacity: (n: number) => void;
  onAskRemove: () => void;
  onCancelRemove: () => void;
  onRemove: () => void;
};

/** The "Floor plan" section of the editor's right column: upload, replace, remove and the opacity slider. */
export function FloorPlanPanel(p: Props) {
  const input = useRef<HTMLInputElement>(null);
  const rangeId = useId();
  const busy = p.busy !== null;
  const loadFailed = p.meta !== null && p.image.status === "error";
  return (
    <section
      aria-labelledby="floor-plan-title"
      aria-busy={busy}
      className="flex flex-col gap-2 text-label font-normal text-text-primary"
    >
      <h3 id="floor-plan-title" className="text-body font-semibold">
        {c.title}
      </h3>
      {p.meta === null ? (
        <p>{c.empty}</p>
      ) : (
        <p role="status">
          {loadFailed
            ? c.loadError
            : p.image.status === "loading"
              ? c.loading
              : c.size(p.meta.width, p.meta.height)}
          {loadFailed && (
            <Button variant="text" size="sm" onClick={p.image.retry}>
              {c.retry}
            </Button>
          )}
        </p>
      )}
      <input
        ref={input}
        type="file"
        accept={PLAN_IMAGE_TYPES.join(",")}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        disabled={busy}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) p.onPick(file);
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          variant="tonal"
          size="sm"
          disabled={busy}
          aria-busy={p.busy === "upload"}
          onClick={() => input.current?.click()}
        >
          {p.busy === "upload" ? c.uploading : p.meta ? c.replace : c.upload}
        </Button>
        {p.meta && (
          <Button variant="tonal" size="sm" disabled={busy} onClick={p.onAskRemove}>
            {p.busy === "remove" ? c.removing : c.remove}
          </Button>
        )}
      </div>
      {p.meta && (
        <div className="flex flex-col gap-1">
          <label htmlFor={rangeId} className="flex justify-between">
            <span>{c.opacity}</span>
            <span>{c.opacityValue(p.opacity)}</span>
          </label>
          <input
            id={rangeId}
            type="range"
            min={PLAN_OPACITY.min}
            max={PLAN_OPACITY.max}
            step={PLAN_OPACITY.step}
            value={p.opacity}
            disabled={busy || !p.shown}
            aria-valuetext={c.opacityValue(p.opacity)}
            onChange={(e) => p.onOpacity(Number(e.target.value))}
          />
        </div>
      )}
      <p className="text-text-secondary">{c.helper}</p>
      {p.error && (
        <p role="alert" className="text-danger">
          {p.error}
        </p>
      )}
      <p aria-live="polite" className="sr-only">
        {p.notice}
      </p>
      <EntityFormDialog
        open={p.confirmRemove}
        title={c.removeConfirm.title}
        subtitle={c.removeConfirm.body}
        submitLabel={c.removeConfirm.submit}
        cancelLabel={c.removeConfirm.cancel}
        submitting={p.busy === "remove"}
        submittingLabel={c.removing}
        dismissible={p.busy !== "remove"}
        onClose={p.onCancelRemove}
        onSubmit={(e) => {
          e.preventDefault();
          p.onRemove();
        }}
      >
        {null}
      </EntityFormDialog>
    </section>
  );
}
