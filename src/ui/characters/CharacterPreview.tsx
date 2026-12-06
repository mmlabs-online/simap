import type { AvatarView } from "@/lib/sprites/avatar";
import { FilterChips } from "../Chip";
import { charactersCopy } from "../copy/characters";
import { PreviewCanvas } from "../portal/PreviewCanvas";
import type { Boxed } from "../portal/pixel-look-preview";
import type { Atlas } from "../roomlayout/loadAtlas";
import type { PreviewPart } from "./characters-state";

const copy = charactersCopy.preview;

const VIEW_OPTIONS = [
  { value: "front" as const, label: copy.views.front },
  { value: "back" as const, label: copy.views.back },
];

export type CharacterPreviewProps = {
  atlas: Atlas | null;
  atlasFailed: boolean;
  /** The sample for the current view (`samplePreview`); null when it cannot be drawn. */
  sample: { box: Boxed; pantsDrawn: boolean } | null;
  parts: readonly PreviewPart[];
  view: AvatarView;
  onViewChange: (view: AvatarView) => void;
  /** The selected uploaded item's sheet while it is not drawable; null or absent draws the sample. */
  sheet?: "loading" | "failed" | null;
};

const MARKS = { hidden: copy.hiddenMark, draft: copy.draftMark };

/** The sample character on a dotted stage: front or back, one large figure and 1x and 2x copies. Pure view. */
export function CharacterPreview({
  atlas,
  atlasFailed,
  sample,
  parts,
  view,
  onViewChange,
  sheet = null,
}: CharacterPreviewProps) {
  const canvas = (scale: 1 | 2 | 4) => (
    <PreviewCanvas
      atlas={atlas}
      box={sample?.box ?? null}
      scale={scale}
      label={copy.label(copy.views[view], scale)}
    />
  );
  const unavailable = atlasFailed || (!sheet && atlas !== null && sample === null);
  return (
    <section
      aria-label={copy.heading}
      className="overflow-hidden rounded-lg border border-divider bg-tile"
    >
      <div
        className="relative flex flex-col gap-3 p-3"
        style={{
          backgroundImage: "radial-gradient(circle, var(--color-divider) 1px, transparent 1px)",
          backgroundSize: "12px 12px",
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <span className="text-caption font-semibold uppercase tracking-wide text-text-secondary">
            {copy.stageLabel}
          </span>
          <FilterChips
            ariaLabel={copy.viewToggleLabel}
            options={VIEW_OPTIONS}
            value={view}
            onChange={onViewChange}
          />
        </div>
        {unavailable ? (
          <p className="text-caption text-text-secondary">{copy.unavailable}</p>
        ) : sheet === "failed" ? (
          <p className="text-caption text-text-secondary">{copy.sheetFailed}</p>
        ) : sheet === "loading" ? (
          <div className="flex min-h-40 items-center justify-center" aria-busy="true">
            <p className="text-caption text-text-secondary">{copy.sheetLoading}</p>
          </div>
        ) : (
          <div
            className="flex items-end justify-between gap-3"
            aria-busy={atlas ? undefined : true}
          >
            <div className="flex flex-1 justify-center">{canvas(4)}</div>
            <div className="flex flex-col items-center gap-2">
              {canvas(1)}
              {canvas(2)}
            </div>
          </div>
        )}
      </div>
      <div className="flex flex-col gap-1 border-t border-divider px-3 py-2 text-caption text-text-secondary">
        {parts.length > 0 && (
          <p className="font-medium text-text-primary">
            {charactersCopy.row.previewing}{" "}
            {parts.map((p) => (p.mark ? `${p.name} ${MARKS[p.mark]}` : p.name)).join(" · ")}
          </p>
        )}
        {sample && !sample.pantsDrawn && <p>{copy.pantsNote}</p>}
        <p>{copy.caption}</p>
      </div>
    </section>
  );
}
