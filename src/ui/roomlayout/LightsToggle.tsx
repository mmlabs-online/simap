"use client";

import { useEffect } from "react";
import { lightsKeyAction } from "@/lib/fake-terminal";
import { Icon } from "../Icon";
import { lightsCopy } from "../copy/lights";

/** The lightbulb button at the map's bottom-right corner (D211). Pressed means the lights are off. */
export function LightsButton({ off, onToggle }: { off: boolean; onToggle: () => void }) {
  const label = off ? lightsCopy.turnOn : lightsCopy.turnOff;
  return (
    <button
      type="button"
      aria-pressed={off}
      aria-label={label}
      title={label}
      onClick={onToggle}
      className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-md border border-border bg-surface text-text-primary shadow-sm hover:text-text-primary aria-pressed:bg-tile"
    >
      <Icon name="lightbulb" filled={off} />
    </button>
  );
}

/** Backtick toggles the lights anywhere on the page except in text fields. */
export function useLightsKey(onToggle: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (lightsKeyAction(e) === "toggle") onToggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onToggle]);
}
