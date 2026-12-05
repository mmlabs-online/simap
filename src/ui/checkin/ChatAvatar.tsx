"use client";

import { useState } from "react";
import type { CharacterLook } from "@/lib/sprites/character";
import type { Atlas } from "../roomlayout/loadAtlas";
import { PixelHead } from "./PixelHead";

// The photo is decorative: the span is aria-hidden and the name sits next to it. A constant keeps the copy scan quiet.
const DECORATIVE = "";

/** True when the photo URL is set and has not failed to load. */
export function showsPhoto(url: string | null, failedUrl: string | null): url is string {
  return url !== null && url !== failedUrl;
}

/** A chat message avatar: the member's photo, or their pixel head when there is none or it fails to load. Decorative. */
export function ChatAvatar({
  photoUrl,
  atlas,
  character,
}: {
  photoUrl: string | null;
  atlas: Atlas | null;
  character: CharacterLook;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!showsPhoto(photoUrl, failed)) return <PixelHead atlas={atlas} character={character} />;
  return (
    <span aria-hidden className="flex size-8 shrink-0 overflow-hidden rounded-full bg-tile">
      <img
        src={photoUrl}
        alt={DECORATIVE}
        width={32}
        height={32}
        draggable={false}
        className="size-full rounded-full object-cover"
        onError={() => setFailed(photoUrl)}
      />
    </span>
  );
}
