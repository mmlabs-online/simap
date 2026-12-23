"use client";

import { useMemo } from "react";
import { uploadedRefsOf } from "@/lib/sprites/worn-sheets";
import { petOps } from "../portal/pixel-look-preview";
import { PreviewCanvas } from "../portal/PreviewCanvas";
import { useAtlas } from "../roomlayout/useAtlas";
import { useWornSheets } from "../roomlayout/useWornSheets";

/** A pet by its sprite key ("pet.shiba" or an uploaded one), sitting and facing front; a placeholder without art. */
export function PetFigure({ petKey, name }: { petKey: string; name: string }) {
  const { atlas: office } = useAtlas();
  const refs = useMemo(() => uploadedRefsOf([], [petKey]), [petKey]);
  const atlas = useWornSheets(office, refs);
  const box = useMemo(
    () => (atlas ? petOps(atlas.manifest, petKey, { anim: "sit", dir: "s" }) : null),
    [atlas, petKey],
  );
  return <PreviewCanvas atlas={atlas} box={box} scale={2} label={name} />;
}
