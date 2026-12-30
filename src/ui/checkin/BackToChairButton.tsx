"use client";

import { useLayoutEffect } from "react";
import { Button } from "../Button";
import { movementCopy } from "../copy/movement";

/** **Back to my chair** (GAM-16). It leaves as it works, so a focused one hands the focus to the map. */
export function BackToChairButton({ onPress }: { onPress: () => void }) {
  useLayoutEffect(
    () => () => {
      if (document.activeElement?.hasAttribute("data-back-to-chair"))
        document.querySelector<HTMLElement>("[data-map-frame]")?.focus();
    },
    [],
  );
  return (
    <Button
      type="button"
      variant="pixel"
      data-back-to-chair=""
      aria-label={movementCopy.backToChairLabel}
      onClick={onPress}
    >
      {movementCopy.backToChair}
    </Button>
  );
}
