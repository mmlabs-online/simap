"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import type { CelebrationLine } from "@/lib/points/celebration";
import { Button, IconButton } from "../Button";
import { cookieCelebrationCopy as copy } from "../copy/cookie-celebration";
import { portalTabHref } from "../portal/portal-state";
import { celebrationLineText } from "./celebration-lines";

/** Fixed rain positions (percent from the left) and start delays (seconds): 10 cookies, a fall of 1.6 to 2.2 s. */
const RAIN = [
  { left: 6, delay: 0.1, dur: 1.8 },
  { left: 17, delay: 0.7, dur: 2.0 },
  { left: 27, delay: 0.3, dur: 1.7 },
  { left: 38, delay: 1.0, dur: 2.2 },
  { left: 47, delay: 0.0, dur: 1.9 },
  { left: 58, delay: 0.9, dur: 1.6 },
  { left: 68, delay: 0.4, dur: 2.1 },
  { left: 78, delay: 1.2, dur: 1.8 },
  { left: 88, delay: 0.2, dur: 2.0 },
  { left: 94, delay: 0.8, dur: 1.7 },
];
const RAIN_TIMEOUT_MS = 3500;
/** Index of the cookie that lands last (largest delay + duration); the rain ends when it finishes. */
export const LAST_RAIN_INDEX = RAIN.reduce(
  (best, r, i) => (r.delay + r.dur > RAIN[best].delay + RAIN[best].dur ? i : best),
  0,
);

const sprite = { imageRendering: "pixelated" } as const;

/** Decorative scene band: cookies fall once behind a larger cookie that pops in. With reduced motion: one still cookie. */
function CookieRainScene({ reducedMotion }: { reducedMotion: boolean }) {
  const [raining, setRaining] = useState(true);
  useEffect(() => {
    if (reducedMotion) return;
    const t = setTimeout(() => setRaining(false), RAIN_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [reducedMotion]);
  return (
    <div className="cc-scene" aria-hidden="true">
      {!reducedMotion &&
        raining &&
        RAIN.map((r, i) => (
          // eslint-disable-next-line @next/next/no-img-element -- static pixel art, no optimisation wanted
          <img
            key={r.left}
            src="/sprites/cookie.png"
            alt="" // copy-ok: decorative, empty alt
            aria-hidden="true"
            width={16}
            height={16}
            draggable={false}
            className="cc-rain"
            style={{
              ...sprite,
              left: `${r.left}%`,
              animationDelay: `${r.delay}s`,
              animationDuration: `${r.dur}s`,
            }}
            onAnimationEnd={i === LAST_RAIN_INDEX ? () => setRaining(false) : undefined}
          />
        ))}
      {/* eslint-disable-next-line @next/next/no-img-element -- static pixel art, no optimisation wanted */}
      <img
        src="/sprites/cookie.png"
        alt="" // copy-ok: decorative, empty alt
        aria-hidden="true"
        width={48}
        height={48}
        draggable={false}
        className={reducedMotion ? "cc-hero" : "cc-hero cc-hero-pop"}
        style={sprite}
      />
    </div>
  );
}

/**
 * The cookie celebration pop-up (PTS-14, design B). A modal `<dialog>` labelled by its title and described by the
 * lines, not an alert. Esc and the x close it; a backdrop click does nothing. Focus starts on "Yay!" and returns on close.
 */
export function CookieCelebrationDialog({
  open,
  title,
  lines,
  more,
  cutoff,
  reducedMotion,
  onClose,
}: {
  open: boolean;
  title: string;
  lines: CelebrationLine[];
  more: number;
  cutoff: string | null;
  reducedMotion: boolean;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const footerRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const listId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!open || !el) return;
    const before = document.activeElement as HTMLElement | null;
    el.showModal();
    footerRef.current?.querySelector<HTMLElement>("[data-cc-yay]")?.focus();
    return () => {
      el.close();
      before?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={listId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto max-h-[calc(100dvh_-_2*var(--space-5))] w-[calc(100%_-_2*var(--space-5))] max-w-sm overflow-hidden rounded-2xl bg-cream p-0 text-text-primary shadow-dialog backdrop:bg-black/40"
      style={{ animation: "popin var(--duration-ui) ease-out" }}
    >
      <div className="aw-card relative flex max-h-[inherit] min-h-0 flex-col">
        <div className="absolute right-2.5 top-2.5 z-10 rounded-lg bg-surface/85">
          <IconButton icon="close" label={copy.close} onClick={onClose} />
        </div>
        <div className="shrink-0">
          <CookieRainScene reducedMotion={reducedMotion} />
        </div>
        <h2 id={titleId} className="shrink-0 px-5 pt-4 text-center text-subtitle text-text-primary">
          {title}
        </h2>
        <ul
          id={listId}
          className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-5 py-3 text-label [overflow-wrap:anywhere]"
        >
          {lines.map((line, i) => {
            const { text, quote } = celebrationLineText(line, cutoff);
            return (
              <li key={i} className="flex flex-col">
                <span>{text}</span>
                {quote && <span className="text-caption text-text-secondary">{`“${quote}”`}</span>}
              </li>
            );
          })}
        </ul>
        <div
          ref={footerRef}
          className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-divider px-5 py-3"
        >
          {more > 0 && <span className="text-label text-text-secondary">{copy.more(more)}</span>}
          <Link
            href={portalTabHref("/portal", "points")}
            onClick={onClose}
            className="text-label font-semibold text-text-pixel underline"
          >
            {copy.seeHistory}
          </Link>
          <Button variant="pixel" onClick={onClose} data-cc-yay="">
            {copy.yay}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
