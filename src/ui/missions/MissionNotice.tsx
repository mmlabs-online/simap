"use client";

import { useEffect, useRef } from "react";

/** A refusal that outlives the card it came from. Takes focus when it appears or changes (the clicked button may be gone). */
export function MissionNotice({ text }: { text: string | null }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (text !== null) ref.current?.focus();
  }, [text]);
  if (text === null) return null;
  return (
    <p
      ref={ref}
      role="alert"
      tabIndex={-1}
      className="text-label font-semibold text-danger outline-none"
    >
      {text}
    </p>
  );
}
