"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "../Button";
import { scenePictureCopy as copy } from "../copy/scene-picture";
import { LotteryDialog } from "../gaming/LotteryDialog";
import { useReducedMotion } from "../roomlayout/useReducedMotion";
import { canCopyImage } from "./clipboard";
import { FLASH_MS, type ScenePicture } from "./useScenePicture";

const FALLBACK_FOCUS = ["[data-scene-picture-button]", "[data-map-frame]"] as const;

/** The countdown, the flash, what screen readers hear and the preview dialog (PRE-17). */
export function ScenePictureHost({ picture: p }: { picture: ScenePicture }) {
  const reduced = useReducedMotion();
  const { flow, place } = p.view.state;
  const preview = flow.kind === "preview" && !flow.flash ? flow : null;
  const step = flow.kind === "countdown" ? flow.step : null;
  const open = preview !== null;
  const ready = preview?.status === "ready" && p.view.picture !== null;

  const download = useRef<HTMLDivElement>(null);
  // Runs after the dialog's own effect has opened it.
  useEffect(() => {
    if (open && ready) download.current?.querySelector("button")?.focus();
  }, [open, ready]);
  // Text that is already in a live region when it appears is not read, so it goes in after the dialog opens.
  const [opened, setOpened] = useState(false);
  useEffect(() => setOpened(open), [open]);

  return (
    <>
      <p role="status" className="sr-only">
        {step}
      </p>
      {step !== null && (
        <div
          aria-hidden="true"
          data-picture-countdown=""
          className="pointer-events-none fixed inset-x-0 top-[15%] z-50 flex justify-center"
        >
          <span
            key={step}
            className="rounded-2xl bg-surface px-8 py-3 text-hero font-bold text-text-primary shadow-dialog"
            style={reduced ? undefined : { animation: "popin var(--duration-ui) ease-out" }}
          >
            {step}
          </span>
        </div>
      )}
      {flow.kind === "preview" && flow.flash && !reduced && (
        <div
          aria-hidden="true"
          data-picture-flash=""
          className="pointer-events-none fixed inset-0 z-50 bg-white"
          style={{ animation: `fadein ${FLASH_MS}ms ease-in reverse forwards` }}
        />
      )}
      <LotteryDialog
        open={open}
        title={copy.title}
        closeLabel={copy.close}
        onClose={p.session.close}
        scrimCloses={false}
        fallbackFocus={FALLBACK_FOCUS}
        footer={
          <>
            <div ref={download}>
              <Button type="button" fullWidth disabled={!ready} onClick={p.download}>
                {copy.download}
              </Button>
            </div>
            <div className="flex gap-2">
              {canCopyImage() && (
                <Button type="button" variant="tonal" fullWidth disabled={!ready} onClick={p.copy}>
                  {copy.copy}
                </Button>
              )}
              <Button
                type="button"
                variant="tonal"
                fullWidth
                disabled={place === null}
                onClick={p.session.start}
              >
                {copy.retake}
              </Button>
            </div>
            {place === null && <p className="text-caption text-text-secondary">{copy.retakeOff}</p>}
          </>
        }
      >
        {preview && ready && p.view.picture ? (
          <>
            {/* A blob URL made here: nothing for an image optimiser to do. A real image can be pressed and held. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={p.view.picture.urls[preview.names ? "on" : "off"]}
              alt={copy.alt(
                p.view.picture.itemName,
                p.view.picture.date.label,
                preview.names ? p.view.picture.names : [],
              )}
              className="mx-auto h-auto w-auto max-w-full flex-none"
              // Room for the dialog's title, switch and actions; never tiny on a short screen.
              style={{ maxHeight: "max(14rem, 100dvh - 22rem)" }}
            />
            <label className="flex min-h-11 items-center gap-3 text-label text-text-primary">
              <input
                type="checkbox"
                className="size-5"
                checked={preview.names}
                onChange={(e) => p.session.setNames(e.target.checked)}
              />
              {copy.showNames}
            </label>
          </>
        ) : null}
        {preview?.status === "failed" && (
          <div className="flex flex-col items-start gap-3">
            <p role="alert" className="text-label text-text-primary">
              {copy.failed}
            </p>
            <Button type="button" variant="tonal" onClick={p.session.retry}>
              {copy.tryAgain}
            </Button>
          </div>
        )}
        {preview?.status === "making" && (
          <p className="text-label text-text-secondary">{copy.making}</p>
        )}
        <p role="status" data-picture-status="" className="text-caption text-text-secondary">
          {opened && ready
            ? preview.copy === "copied"
              ? copy.copied
              : preview.copy === "failed"
                ? copy.copyFailed
                : copy.ready
            : ""}
        </p>
      </LotteryDialog>
    </>
  );
}
