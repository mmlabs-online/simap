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

/**
 * A member avatar (chat, Online list, cookie boards): the member's photo, or their pixel head when there is none or it
 * fails to load (D227). Decorative.
 */
export function ChatAvatar({
  photoUrl,
  atlas,
  character,
  size = 32,
}: {
  photoUrl: string | null;
  atlas: Atlas | null;
  character: CharacterLook;
  /** Box size in px (default 32). */
  size?: number;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!showsPhoto(photoUrl, failed))
    return <PixelHead atlas={atlas} character={character} size={size} />;
  return (
    <span
      aria-hidden
      className="flex size-8 shrink-0 overflow-hidden rounded-full bg-tile"
      style={size === 32 ? undefined : { width: size, height: size }}
    >
      <img
        src={photoUrl}
        alt={DECORATIVE}
        width={size}
        height={size}
        draggable={false}
        className="size-full rounded-full object-cover"
        onError={() => setFailed(photoUrl)}
      />
    </span>
  );
}
