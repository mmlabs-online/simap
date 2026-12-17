import type { CharacterLook } from "@/lib/sprites/character";
import { portalCopy } from "../copy/portal";
import type { Atlas } from "../roomlayout/loadAtlas";
import { PoseControls } from "./PoseControls";
import { PreviewCanvas } from "./PreviewCanvas";
import { besidePet, petOps, posePreview, poseOfCell, type PoseCell } from "./pixel-look-preview";
import type { PickerPet } from "./pixel-look-state";

const copy = portalCopy.profile.character;

export type LookStageProps = {
  atlas: Atlas | null;
  atlasFailed: boolean;
  character: CharacterLook;
  /** The equipped pet drawn beside the character in the large and 1x previews; null for none. */
  pet?: PickerPet | null;
  pose: PoseCell;
  onPoseChange: (pose: PoseCell) => void;
};

/** The sticky dotted "A little you" stage: the selected pose large (4x) and at 1x, with the Pose and Facing controls. Pure view. */
export function LookStage({
  atlas,
  atlasFailed,
  character,
  pet = null,
  pose,
  onPoseChange,
}: LookStageProps) {
  const charBox = atlas
    ? (posePreview(atlas.manifest, character, poseOfCell(pose))?.box ?? null)
    : null;
  const petBox = atlas && pet ? petOps(atlas.manifest, pet.key, pose) : null;
  const box = charBox ? besidePet(charBox, petBox) : null;
  const label = copy.cell(copy.dirs[pose.dir], copy.poses[pose.anim]);
  const preview = (scale: 1 | 2 | 4) => (
    <PreviewCanvas
      atlas={atlas}
      box={box}
      scale={scale}
      label={
        pet && petBox
          ? copy.previewWithPet(label, scale, pet.name)
          : copy.previewLabel(label, scale)
      }
    />
  );
  return (
    <div className="sticky top-0 z-10 overflow-hidden rounded-lg border border-divider bg-tile shadow-card [@media(max-height:480px)]:static">
      <div
        className="relative flex flex-col gap-3 p-3"
        style={{
          backgroundImage: "radial-gradient(circle, var(--color-divider) 1px, transparent 1px)",
          backgroundSize: "12px 12px",
        }}
      >
        <span className="text-caption font-semibold uppercase tracking-wide text-text-secondary">
          {copy.stageLabel}
        </span>
        {atlasFailed ? (
          <p className="text-caption text-text-secondary">{copy.previewUnavailable}</p>
        ) : (
          <>
            <div
              className="flex items-end justify-between gap-3"
              aria-busy={atlas ? undefined : true}
            >
              <div className="flex flex-1 justify-center sm:hidden">{preview(2)}</div>
              <div className="hidden flex-1 justify-center sm:flex">{preview(4)}</div>
              <div className="hidden flex-col items-center gap-2 sm:flex">{preview(1)}</div>
            </div>
            <PoseControls pose={pose} onChange={onPoseChange} />
          </>
        )}
      </div>
      <p className="hidden border-t border-divider px-3 py-2 text-center sm:block text-caption text-text-secondary">
        {copy.mapsCaption}
      </p>
    </div>
  );
}
