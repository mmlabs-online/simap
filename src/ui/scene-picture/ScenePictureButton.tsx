"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { Button } from "../Button";
import { scenePictureCopy as copy } from "../copy/scene-picture";
import { warmFont } from "./compose";
import type { ScenePicture } from "./useScenePicture";

function Control({ picture }: { picture: ScenePicture }) {
  const ref = useRef<HTMLSpanElement>(null);
  // A button that goes away with the focus on it hands the focus to the map, so the arrow keys walk.
  useLayoutEffect(() => {
    const el = ref.current;
    return () => {
      if (el?.contains(document.activeElement))
        document.querySelector<HTMLElement>("[data-map-frame]")?.focus();
    };
  }, []);
  useEffect(() => warmFont(), []);
  return (
    <span ref={ref} className="contents">
      <Button
        type="button"
        variant="pixel"
        data-scene-picture-button=""
        onClick={picture.counting ? picture.session.cancel : picture.session.start}
        // A held Enter key must not start and cancel over and over.
        onKeyDown={(e) => {
          if (e.repeat) e.preventDefault();
        }}
      >
        {picture.counting ? copy.cancel : copy.take}
      </Button>
    </span>
  );
}

/** Take photo, only while the own character is on a place of a scene; Cancel during the countdown (PRE-17). */
export function ScenePictureButton({ picture }: { picture: ScenePicture }) {
  const shown = picture.counting || picture.view.state.place !== null;
  return shown ? <Control picture={picture} /> : null;
}
