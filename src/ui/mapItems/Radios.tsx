"use client";

import { useRef } from "react";
import { mapItemsCopy } from "../copy/mapItems";
import { Button } from "../Button";
import { nextTabIndex } from "../tab-keys";

const ed = mapItemsCopy.editor;
const CHANGED_DOT = "ml-1 inline-block size-1.5 rounded-full bg-pixel-primary align-middle";

/** A radio group of buttons with arrow-key movement. */
export function Radios<T extends string>({
  label,
  options,
  value,
  disabled,
  onSelect,
  className,
}: {
  label: string;
  options: { id: T; label: string; changed?: boolean }[];
  value: T;
  disabled: boolean;
  onSelect: (id: T) => void;
  className: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div ref={ref} role="radiogroup" aria-label={label} className={className}>
      {options.map((o, i) => {
        const on = o.id === value;
        return (
          <Button
            key={o.id}
            variant="outlined"
            size="sm"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            disabled={disabled}
            onClick={() => onSelect(o.id)}
            onKeyDown={(e) => {
              const next = nextTabIndex(e.key, i, options.length);
              if (next === null) return;
              e.preventDefault();
              onSelect(options[next]!.id);
              ref.current?.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus();
            }}
            className="flex-1 aria-checked:border-pixel-primary aria-checked:bg-tile aria-checked:font-semibold"
          >
            {on && <span aria-hidden="true">✓ </span>}
            {o.label}
            {o.changed && (
              <>
                <span aria-hidden="true" className={CHANGED_DOT} />
                <span className="sr-only"> {ed.changed}</span>
              </>
            )}
          </Button>
        );
      })}
    </div>
  );
}
