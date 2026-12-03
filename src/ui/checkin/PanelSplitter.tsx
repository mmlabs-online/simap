"use client";

import type { KeyboardEvent, PointerEvent, RefObject } from "react";
import {
  PANEL_MIN_PX,
  clampPanelWidth,
  panelMaxPx,
  panelWidthForKey,
} from "@/lib/checkin-panel-width";
import { checkinCopy } from "../copy/checkin";

/**
 * The drag handle between the check-in side panel and the map (SIM-130). Desktop (lg) only. The pointer is
 * captured on the handle, so a drag needs no window listeners.
 */
export function PanelSplitter({
  width,
  viewport,
  containerRef,
  onChange,
}: {
  width: number;
  viewport: number;
  /** The grid root; the panel starts at its left edge plus its padding. */
  containerRef: RefObject<HTMLElement | null>;
  onChange: (width: number) => void;
}) {
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const root = containerRef.current;
    if (!root || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const left = root.getBoundingClientRect().left + parseFloat(getComputedStyle(root).paddingLeft);
    onChange(clampPanelWidth(e.clientX - left, viewport));
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const next = panelWidthForKey(e.key, width, viewport);
    if (next === null) return;
    e.preventDefault();
    onChange(next);
  };
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={checkinCopy.panelSplitter.label}
      aria-valuenow={width}
      aria-valuemin={PANEL_MIN_PX}
      aria-valuemax={panelMaxPx(viewport)}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onKeyDown={onKeyDown}
      className="absolute inset-y-0 -left-3 hidden w-2 cursor-col-resize touch-none rounded-full bg-transparent hover:bg-border focus-visible:bg-border lg:block"
    />
  );
}
