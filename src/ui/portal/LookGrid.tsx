"use client";

import { useMemo } from "react";
import type { CharacterLook } from "@/lib/sprites/character";
import { portalCopy } from "../copy/portal";
import type { Atlas } from "../roomlayout/loadAtlas";
import { PreviewCanvas } from "./PreviewCanvas";
import {
  posePreview,
  poseOfCell,
  PREVIEW_DIRS,
  PREVIEW_POSES,
  type Boxed,
  type PoseCell,
} from "./pixel-look-preview";

const copy = portalCopy.profile.character;

export type LookGridProps = {
  /** Null while the art loads: every cell is a placeholder. */
  atlas: Atlas | null;
  character: CharacterLook;
  selected: PoseCell;
  onSelect: (cell: PoseCell) => void;
};

const cellKey = (c: PoseCell) => `${c.dir}.${c.anim}`;

const cellClass =
  "flex min-h-control min-w-control cursor-pointer items-center justify-center rounded-md border border-divider bg-surface p-1 aria-pressed:border-pixel-primary aria-pressed:ring-2 aria-pressed:ring-pixel-primary";

/** The 3 directions x 4 poses preview at 2x; each cell is a toggle that picks the pose shown large. Pure view. */
export function LookGrid({ atlas, character, selected, onSelect }: LookGridProps) {
  const boxes = useMemo(() => {
    const out = new Map<string, Boxed | null>();
    if (!atlas) return out;
    for (const dir of PREVIEW_DIRS) {
      for (const { anim } of PREVIEW_POSES) {
        const cell = { dir, anim };
        out.set(
          cellKey(cell),
          posePreview(atlas.manifest, character, poseOfCell(cell))?.box ?? null,
        );
      }
    }
    return out;
  }, [atlas, character]);

  return (
    <section
      aria-label={copy.gridLabel}
      aria-busy={atlas ? undefined : true}
      className="grid grid-cols-[auto_repeat(4,minmax(0,1fr))] items-center gap-1"
    >
      <span aria-hidden="true" />
      {PREVIEW_POSES.map(({ anim }) => (
        <span key={anim} className="text-center text-caption text-text-secondary">
          {copy.poses[anim]}
        </span>
      ))}
      {PREVIEW_DIRS.map((dir) => (
        <div key={dir} className="contents">
          <span className="text-caption text-text-secondary">{copy.dirs[dir]}</span>
          {PREVIEW_POSES.map(({ anim }) => {
            const cell = { dir, anim };
            const box = boxes.get(cellKey(cell)) ?? null;
            const label = copy.cell(copy.dirs[dir], copy.poses[anim]);
            return (
              <button
                key={anim}
                type="button"
                className={cellClass}
                aria-pressed={selected.dir === dir && selected.anim === anim}
                aria-label={label}
                onClick={() => onSelect(cell)}
              >
                {atlas && !box ? (
                  <span className="text-caption text-text-secondary">{copy.cellUnavailable}</span>
                ) : (
                  <PreviewCanvas atlas={atlas} box={box} scale={2} label={label} decorative />
                )}
              </button>
            );
          })}
        </div>
      ))}
    </section>
  );
}
