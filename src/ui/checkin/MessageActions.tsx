import type { DeleteState } from "@/lib/chat/delete";
import { Button } from "../Button";
import { apiErrorMessage } from "../copy/api";
import { chatCopy } from "../copy/chat";
import { Icon } from "../Icon";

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
      <span className={`group/unsend relative flex-none ${REVEAL}`}>
        {/* A small icon with no hover fill; the invisible ::before keeps a 44 px touch target. */}
        <button
          type="button"
          aria-label={chatCopy.deleteLabel(name, time)}
          autoFocus={state.kind === "idle" && state.focusId === id}
          onClick={() => onAsk(id)}
          className="relative inline-flex size-6 cursor-pointer items-center justify-center rounded-sm text-text-secondary transition-colors duration-(--duration-ui) hover:text-text-primary before:absolute before:left-1/2 before:top-1/2 before:size-control before:-translate-x-1/2 before:-translate-y-1/2"
        >
          <Icon name="undo" size={16} />
        </button>
        <span
          aria-hidden="true"
          data-slot="unsend-tooltip"
          className="pointer-events-none absolute bottom-full left-1/2 mb-1 -translate-x-1/2 whitespace-nowrap rounded-sm border border-border bg-surface px-2 py-1 text-caption text-text-primary opacity-0 shadow-card transition-opacity duration-(--duration-ui) group-hover/unsend:opacity-100 group-focus-within/unsend:opacity-100"
        >
          {chatCopy.delete}
        </span>
      </span>
    );
  }
  const busy = state.kind === "deleting";
  return (
    <>
      <span
        role="group"
        aria-label={chatCopy.deleteConfirm}
        className="flex basis-full flex-wrap items-center gap-2"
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
