import { useId } from "react";
import {
  CHARACTER_OPTION_LIMITS,
  type ColourKind,
  type ColourTones,
} from "@/lib/character-options/types";
import { colourTones } from "@/lib/character-options/tones";
import { charactersCopy } from "../copy/characters";
import { Button } from "../Button";
import { DialogField } from "../EntityFormDialog";
import { hexInput } from "./characters-state";

const copy = charactersCopy.add;

/** The native picker needs a value even while the text is not a valid colour; black is only a placeholder. */
const PICKER_FALLBACK = `#${"0".repeat(6)}`;
const TONE_ORDER = ["light", "mid", "dark"] as const;

/** The three tones as small swatches, each with its hex as text (colour is never the only signal). */
export function ToneChips({ tones }: { tones: ColourTones }) {
  return (
    <ul role="list" className="flex flex-wrap items-center gap-2">
      {TONE_ORDER.map((t) => (
        <li key={t} className="flex items-center gap-1 text-caption text-text-secondary">
          <span
            aria-hidden="true"
            className="size-3 rounded-sm border border-divider"
            style={{ backgroundColor: tones[t] }}
          />
          <span>{copy.tones[t]}</span>
          <span className="font-mono">{tones[t]}</span>
        </li>
      ))}
    </ul>
  );
}

export type AddColourFormProps = {
  kind: ColourKind;
  name: string;
  hex: string;
  nameError: string | null;
  hexError: string | null;
  busy: boolean;
  onChange: (patch: { name?: string; hex?: string }) => void;
  onSubmit: () => void;
  onCancel: () => void;
};

/** Inline form that adds a colour: name, hex text and a native picker kept in sync. Pure: state comes from props. */
export function AddColourForm({
  kind,
  name,
  hex,
  nameError,
  hexError,
  busy,
  onChange,
  onSubmit,
  onCancel,
}: AddColourFormProps) {
  const id = useId();
  const valid = hexInput(hex);
  const tones = valid ? colourTones(valid) : null;
  return (
    <form
      aria-label={copy.title(charactersCopy.kinds[kind])}
      className="flex flex-col gap-3 border-t border-divider px-5 py-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") onCancel();
      }}
    >
      <p className="text-label font-medium text-text-primary">
        {copy.title(charactersCopy.kinds[kind])}
      </p>
      <DialogField
        label={copy.nameLabel}
        icon="edit"
        value={name}
        maxLength={CHARACTER_OPTION_LIMITS.name}
        autoComplete="off"
        aria-invalid={nameError ? true : undefined}
        aria-describedby={nameError ? `${id}-name` : undefined}
        onChange={(e) => onChange({ name: e.target.value })}
      />
      {nameError && (
        <p id={`${id}-name`} role="alert" className="text-caption text-danger">
          {nameError}
        </p>
      )}
      <div className="flex items-end gap-3">
        <div className="min-w-0 flex-1">
          <DialogField
            label={copy.hexLabel}
            icon="palette"
            value={hex}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={hexError ? true : undefined}
            aria-describedby={hexError ? `${id}-hex` : undefined}
            onChange={(e) => onChange({ hex: e.target.value })}
          />
        </div>
        <input
          type="color"
          aria-label={copy.pickerLabel}
          className="h-control w-12 cursor-pointer rounded-lg border border-border-strong bg-surface p-1"
          value={valid ?? PICKER_FALLBACK}
          onChange={(e) => onChange({ hex: e.target.value })}
        />
      </div>
      {hexError && (
        <p id={`${id}-hex`} role="alert" className="text-caption text-danger">
          {hexError}
        </p>
      )}
      {tones && (
        <div className="flex flex-col gap-1">
          <span className="text-caption font-medium text-text-secondary">{copy.tonesLabel}</span>
          <ToneChips tones={tones} />
          <span className="text-caption text-text-secondary">{copy.flatNote}</span>
        </div>
      )}
      <p className="text-caption text-text-secondary">{copy.fixed}</p>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={busy}>
          {copy.submit}
        </Button>
        <Button variant="tonal" size="sm" onClick={onCancel}>
          {copy.cancel}
        </Button>
      </div>
    </form>
  );
}
