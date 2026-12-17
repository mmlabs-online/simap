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
    <>
      <div className="sticky top-0 z-10 overflow-hidden rounded-lg border border-divider bg-tile shadow-card tight:static">
        <div
          className="@container relative flex flex-col gap-1 p-2"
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
            <div
              className="flex flex-col items-center gap-2 @2xl:flex-row @2xl:gap-3"
              aria-busy={atlas ? undefined : true}
            >
              <div className="flex shrink-0 justify-center sm:hidden">{preview(2)}</div>
              <div className="hidden shrink-0 justify-center sm:flex">{preview(4)}</div>
              <div className="w-full min-w-0 @2xl:flex-1">
                <PoseControls pose={pose} onChange={onPoseChange} />
              </div>
            </div>
          )}
        </div>
      </div>
      {!atlasFailed && (
        <div className="hidden items-center gap-3 sm:flex">
          {preview(1)}
          <p className="text-caption text-text-secondary">{copy.mapsCaption}</p>
        </div>
      )}
    </>
  );
}
