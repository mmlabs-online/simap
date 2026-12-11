import { EMOTES, type Emote } from "@/lib/realtime/emotes";
import { emotesCopy } from "../copy/emotes";
import { ActionMenu } from "./ActionMenu";

/** PRE-11: the emote dropdown beside Capture. Pure: state and handlers come from props. Rendered only while checked in here. */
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
    <>
      <ActionMenu
        label={emotesCopy.menuLabel}
        disabled={busy}
        trigger={
          <>
            <span aria-hidden="true">{emotesCopy.glyph.wave}</span>
            {emotesCopy.trigger}
          </>
        }
        items={EMOTES.map((key) => ({
          key,
          label: emotesCopy.label[key],
          icon: <span aria-hidden="true">{emotesCopy.glyph[key]}</span>,
          onSelect: () => onSend(key),
        }))}
      />
      {errorCode ? (
        <p role="alert" className="w-full text-label font-semibold text-danger">
          {emotesCopy.error(errorCode)}
        </p>
      ) : null}
    </>
  );
}
