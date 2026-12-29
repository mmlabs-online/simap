"use client";

import { useEffect, useId, useRef } from "react";
import { Button } from "../Button";
import { tugSheetCopy } from "../copy/tug";

const copy = tugSheetCopy.leave;

/**
 * "Leave this match?", where the big button was (GAM-21 *Sheet*). The match goes on behind it. "Keep playing" ("Keep
 * trying" for an unconfirmed start) is where the thumb is and has the focus; "Leave" works after a moment.
 */
export function TugLeave(p: {
  /** The start has no answer yet: there may be no match. */
  unconfirmed: boolean;
  ready: boolean;
  onStay: () => void;
  onLeave: () => void;
}) {
  const titleId = useId();
  const textId = useId();
  const stay = useRef<HTMLDivElement>(null);
  useEffect(() => stay.current?.querySelector("button")?.focus({ preventScroll: true }), []);
  return (
    <div
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={textId}
      data-tug-leave=""
      className="flex flex-col gap-2 text-center tight:gap-1"
    >
      <h3 id={titleId} className="text-subtitle font-bold">
        {p.unconfirmed ? copy.startTitle : copy.title}
      </h3>
      <p id={textId} className="text-body text-balance text-text-secondary">
        {p.unconfirmed ? copy.startText : copy.text}
      </p>
      <Button variant="outlined" fullWidth disabled={!p.ready} onClick={p.onLeave}>
        {copy.leave}
      </Button>
      <div ref={stay} className="contents">
        <Button
          size="lg"
          fullWidth
          className="min-h-16 tight:min-h-12"
          data-tug-first=""
          onClick={p.onStay}
        >
          {p.unconfirmed ? copy.keepTrying : copy.stay}
        </Button>
      </div>
    </div>
  );
}
