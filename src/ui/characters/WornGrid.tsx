import { PET_GRID_DIRS, PET_GRID_POSES, WORN_DIRS, WORN_POSES } from "../portal/pixel-look-preview";
import { PreviewCanvas } from "../portal/PreviewCanvas";
import { charactersCopy } from "../copy/characters";
import type { WornPreview } from "./useWornPreview";

const copy = charactersCopy.upload.worn;
const SCALES = [1, 2] as const;

export type WornGridProps = Pick<WornPreview, "state" | "atlas" | "grid"> & {
  /** A pet draft: shows the pet frame table instead of the sample character table. */
  pet?: WornPreview["pet"];
};

/** The worn-item grid (rows: directions, columns: poses) at 1x and 2x. Pure view; the state comes from `useWornPreview`. */
export function WornGrid({ state, atlas, grid, pet }: WornGridProps) {
  if (state === "failed" || state === "unavailable" || state === "unchecked") {
    return <p className="text-caption text-text-secondary">{copy[state]}</p>;
  }
  if (state !== "ready" && state !== "loading") return null;
  const loading = state === "loading";
  if (pet !== undefined && pet !== null) return <PetTable atlas={atlas} pet={pet} />;
  return (
    <div className="flex flex-col gap-3 overflow-x-auto" aria-busy={loading ? true : undefined}>
      {loading && <p className="text-caption text-text-secondary">{copy.loading}</p>}
      {(loading ? SCALES.slice(0, 1) : SCALES).map((scale) => (
        <table key={scale} className="w-max border-separate border-spacing-1">
          <caption className="pb-1 text-left text-caption text-text-secondary">
            {copy.caption(scale)}
          </caption>
          <thead>
            <tr>
              <td />
              {WORN_POSES.map((p) => (
                <th key={p.id} scope="col" className="text-caption font-normal text-text-secondary">
                  {copy.poses[p.id as keyof typeof copy.poses]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {WORN_DIRS.map((dir, row) => (
              <tr key={dir}>
                <th scope="row" className="text-left text-caption font-normal text-text-secondary">
                  {copy.dirs[dir]}
                </th>
                {WORN_POSES.map((p, pose) => (
                  <td key={p.id} className="align-bottom">
                    <PreviewCanvas
                      atlas={atlas}
                      box={grid?.cells[row * WORN_POSES.length + pose]?.box ?? null}
                      scale={scale}
                      label={copy.caption(scale)}
                      decorative
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ))}
    </div>
  );
}

const petCopy = charactersCopy.upload.pet;

/** The frames of an uploaded pet (rows: facings, columns: walk 1-4, sit, sleep) at 1x and 2x. */
function PetTable({
  atlas,
  pet,
}: {
  atlas: WornPreview["atlas"];
  pet: NonNullable<WornPreview["pet"]>;
}) {
  return (
    <div className="flex flex-col gap-3 overflow-x-auto">
      {SCALES.map((scale) => (
        <table key={scale} className="w-max border-separate border-spacing-1">
          <caption className="pb-1 text-left text-caption text-text-secondary">
            {petCopy.caption(scale)}
          </caption>
          <thead>
            <tr>
              <td />
              {PET_GRID_POSES.map((p) => (
                <th key={p.id} scope="col" className="text-caption font-normal text-text-secondary">
                  {petCopy.poses[p.id]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PET_GRID_DIRS.map((dir, row) => (
              <tr key={dir}>
                <th scope="row" className="text-left text-caption font-normal text-text-secondary">
                  {petCopy.dirs[dir]}
                </th>
                {PET_GRID_POSES.map((p, pose) => (
                  <td key={p.id} className="align-bottom">
                    <PreviewCanvas
                      atlas={atlas}
                      box={pet.cells[row * PET_GRID_POSES.length + pose]?.box ?? null}
                      scale={scale}
                      label={petCopy.caption(scale)}
                      decorative
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ))}
    </div>
  );
}
