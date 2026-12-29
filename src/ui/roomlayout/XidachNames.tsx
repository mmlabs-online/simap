"use client";

import { useState } from "react";
import type { NamePlace } from "@/lib/xidach/name-places";
import { xidachMapCopy } from "../copy/xidach";
import { nextTabIndex } from "../tab-keys";

/** Up and down move like left and right. */
const KEYS: Record<string, string> = { ArrowUp: "ArrowLeft", ArrowDown: "ArrowRight" };

const ALIGN = {
  up: "items-end justify-center",
  down: "items-start justify-center",
  left: "items-center justify-end",
  right: "items-center justify-start",
} as const;

const PILL =
  "rounded-full bg-surface px-1 text-caption leading-4 font-semibold whitespace-nowrap text-text-primary shadow-pixel";

/**
 * The names at the places of the 7 x 5 set (GAM-16). One tab stop for all of them, arrow keys move between them; a
 * shortened name shows in full on hover, focus or a tap. They are buttons, so a click on a name never starts a walk.
 * Only the name takes the pointer: the rest of its box lets a click through to the map.
 */
export function XidachNames({
  places,
  mapWidth,
  own,
}: {
  places: readonly NamePlace[];
  mapWidth: number;
  /** The viewer's own chair (0 = banker): its name lets a click through to the chair (GAM-16). */
  own?: number;
}) {
  const [current, setCurrent] = useState(0);
  if (places.length === 0) return null;
  const stop = Math.min(current, places.length - 1);
  return (
    <div role="group" aria-label={xidachMapCopy.names}>
      {places.map((p, i) => (
        <button
          key={p.seat ?? "banker"}
          type="button"
          data-map-xidach-name={p.seat ?? "banker"}
          tabIndex={i === stop ? 0 : -1}
          onFocus={() => setCurrent(i)}
          // Not every phone focuses a tapped button.
          onClick={(e) => {
            e.stopPropagation();
            e.currentTarget.focus();
          }}
          onKeyDown={(e) => {
            const next = nextTabIndex(KEYS[e.key] ?? e.key, i, places.length);
            if (next === null) return;
            e.preventDefault();
            e.stopPropagation();
            setCurrent(next);
            const all = e.currentTarget.parentElement?.querySelectorAll("button");
            all?.[next]?.focus();
          }}
          className={`group pointer-events-none absolute z-10 flex hover:z-30 focus:z-30 focus-visible:outline-2 focus-visible:outline-pixel-primary ${ALIGN[p.grow]}`}
          style={{ left: p.box.x, top: p.box.y, width: p.box.w, height: p.box.h }}
        >
          <span
            className={`max-w-full truncate ${(p.seat ?? 0) === own ? "" : "pointer-events-auto"} ${PILL}`}
          >
            {p.name}
          </span>
          {/* In full over everything, opening towards the middle of the map. */}
          <span
            aria-hidden="true"
            data-map-xidach-full-name=""
            className={`pointer-events-none absolute top-0 hidden group-hover:block group-focus:block ${p.box.x + p.box.w / 2 < mapWidth / 2 ? "left-0" : "right-0"} ${PILL}`}
          >
            {p.name}
          </span>
        </button>
      ))}
    </div>
  );
}
