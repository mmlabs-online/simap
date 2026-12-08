import { EMOTES, type Emote } from "@/lib/realtime/emotes";
import { emotesCopy } from "../copy/emotes";

/** PRE-11: one button per emote. Pure: state and handlers come from props. Rendered only while checked in here. */
export function EmotePalette({
  busy,
  errorCode,
  onSend,
}: {
  busy: boolean;
  errorCode: string | null;
  onSend: (emote: Emote) => void;
}) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="text-label font-semibold text-text-primary">{emotesCopy.legend}</legend>
      <div className="flex flex-wrap gap-2">
        {EMOTES.map((key) => (
          <button
            key={key}
            type="button"
            disabled={busy}
            aria-label={emotesCopy.label[key]}
            onClick={() => onSend(key)}
            className="flex min-h-control min-w-control items-center justify-center rounded-lg border border-border bg-surface px-3 text-xl enabled:cursor-pointer disabled:cursor-wait disabled:opacity-50"
          >
            <span aria-hidden="true">{emotesCopy.glyph[key]}</span>
          </button>
        ))}
      </div>
      {errorCode ? (
        <p role="alert" className="text-label font-semibold text-danger">
          {emotesCopy.error(errorCode)}
        </p>
      ) : null}
    </fieldset>
  );
}
