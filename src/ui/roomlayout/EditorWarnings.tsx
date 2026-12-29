import { roomlayoutCopy } from "../copy/roomlayout";

const copy = roomlayoutCopy.editor.warnings;

export type EditorWarningsProps = {
  noDoor: boolean;
  /** One entry per seat; `code` is null for a desk that has no seat code yet. */
  unreachable: readonly { key: string; code: string | null }[];
  /** Names of hidden seat sets that new seats use: a save is refused until they are removed. */
  hiddenSets?: readonly string[];
  /** A lobby with no usable door (OQ-289). */
  noDoorLobby?: boolean;
  /** No free tile behind the banker's chair of a xì dách set (GAM-13). */
  bankerBlocked?: boolean;
};

/** Non-blocking layout warnings (PRE-07). Renders nothing when there is none. */
export function EditorWarnings({
  noDoor,
  unreachable,
  hiddenSets = [],
  noDoorLobby = false,
  bankerBlocked = false,
}: EditorWarningsProps) {
  const blocked =
    hiddenSets.length > 0 ? (
      <div
        role="alert"
        className="rounded-md border border-danger bg-danger/10 p-2 text-label font-normal text-text-primary"
      >
        {copy.hiddenSets(hiddenSets)}
      </div>
    ) : null;
  if (!noDoor && !noDoorLobby && !bankerBlocked && unreachable.length === 0) return blocked;
  return (
    <>
      {blocked}
      <div
        role="status"
        className="rounded-md border border-warning/40 bg-warning-tint p-2 text-label font-normal text-text-primary"
      >
        <p className="font-medium">{copy.heading}</p>
        <ul className="list-disc pl-5">
          {noDoor && <li>{copy.noDoor}</li>}
          {noDoorLobby && <li>{copy.noDoorLobby}</li>}
          {unreachable.length > 0 && <li>{copy.unreachable(unreachable.map((u) => u.code))}</li>}
          {bankerBlocked && <li>{copy.bankerBlocked}</li>}
        </ul>
      </div>
    </>
  );
}
