import { Button } from "../Button";
import { chatErrorMessage } from "../checkin/chat-image";
import { xidachSheetCopy } from "../copy/xidach";
import { dropHeldKey } from "./PlayView";
import type { QuickState } from "./quick-lines";

const copy = xidachSheetCopy.quick;

/** Where the row is: it says where to answer a security check. */
export type QuickPlace = "panel" | "dialog" | "dialogCancels";

/** The six fixed lines of GAM-16 *Quick lines*, under one line of status. */
export function QuickLines(p: {
  state: QuickState;
  challenge: boolean;
  busy: boolean;
  place: QuickPlace;
  onPress: (line: string) => void;
}) {
  const { waiting, locked, notice } = p.state;
  const off = locked || p.busy;
  const asking = waiting && p.challenge;
  const failed = !asking && notice !== null && notice.kind !== "sent";
  const status = asking
    ? copy.check[p.place]
    : notice === null
      ? copy.caption
      : notice.kind === "sent"
        ? copy.sent(notice.line)
        : notice.kind === "refused"
          ? chatErrorMessage(notice.code)
          : copy[notice.kind];
  return (
    <div
      role="group"
      aria-label={copy.group}
      className="flex shrink-0 flex-col gap-2 tight:order-2"
    >
      <p
        role="status"
        className={`text-label ${failed ? "font-semibold text-danger" : "text-text-secondary"}`}
      >
        {/* Not read out: the idle caption, and beside the panel the message field says the same about a check. */}
        <span aria-hidden={(asking && p.place === "panel") || (!asking && notice === null)}>
          {status}
        </span>
      </p>
      <div className={`flex flex-wrap gap-2 ${p.place === "panel" ? "pointer-fine:gap-1" : ""}`}>
        {copy.lines.map((line) => (
          <Button
            key={line}
            variant="tonal"
            lang="vi"
            // `aria-disabled`, never `disabled`: the focus stays on the button.
            aria-disabled={off}
            onKeyDown={dropHeldKey}
            onClick={() => {
              if (!off) p.onPress(line);
            }}
            // Smaller beside the map with a mouse, so the six take two rows; a finger keeps 44 px.
            className={`px-3! ${p.place === "panel" ? "pointer-fine:min-h-8! pointer-fine:px-2! pointer-fine:text-caption" : ""} ${off ? "opacity-50" : ""}`}
          >
            {line}
          </Button>
        ))}
      </div>
    </div>
  );
}
