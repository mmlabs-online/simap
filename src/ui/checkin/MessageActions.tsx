import type { DeleteState } from "@/lib/chat/delete";
import { Button } from "../Button";
import { apiErrorMessage } from "../copy/api";
import { chatCopy } from "../copy/chat";

const REVEAL =
  "opacity-0 pointer-events-none transition-opacity duration-(--duration-ui) group-hover/msg:opacity-100 group-hover/msg:pointer-events-auto group-focus-within/msg:opacity-100 group-focus-within/msg:pointer-events-auto group-data-[revealed]/msg:opacity-100 group-data-[revealed]/msg:pointer-events-auto";

/** Unsend control of one message row: a button, or the inline confirm with its busy and error states. */
export function MessageActions({
  id,
  name,
  time,
  state,
  onAsk,
  onCancel,
  onConfirm,
}: {
  id: string;
  name: string;
  time: string;
  state: DeleteState;
  onAsk: (id: string) => void;
  onCancel: () => void;
  onConfirm: (id: string) => void;
}) {
  const mine = state.kind !== "idle" && state.id === id;
  if (!mine) {
    return (
      <span className={REVEAL}>
        <Button
          variant="text"
          size="sm"
          aria-label={chatCopy.deleteLabel(name, time)}
          autoFocus={state.kind === "idle" && state.focusId === id}
          onClick={() => onAsk(id)}
        >
          {chatCopy.delete}
        </Button>
      </span>
    );
  }
  const busy = state.kind === "deleting";
  return (
    <>
      <span
        role="group"
        aria-label={chatCopy.deleteConfirm}
        className="flex flex-wrap items-center gap-2"
        onKeyDown={(e) => {
          if (e.key === "Escape" && !busy) onCancel();
        }}
      >
        <span className="text-label text-text-primary">{chatCopy.deleteConfirm}</span>
        <Button
          variant="danger"
          size="sm"
          disabled={busy}
          aria-busy={busy}
          onClick={() => onConfirm(id)}
        >
          {chatCopy.delete}
        </Button>
        <Button variant="text" size="sm" autoFocus disabled={busy} onClick={onCancel}>
          {chatCopy.deleteCancel}
        </Button>
      </span>
      {state.kind === "failed" && (
        <span role="alert" className="w-full text-label font-semibold text-danger">
          {apiErrorMessage(state.code)}
        </span>
      )}
    </>
  );
}
