import type { Ref } from "react";
import Link from "next/link";
import { portalTabHref } from "../portal/portal-state";
import { Button } from "../Button";
import { pushCopy } from "../copy/push";

/** The one-time chat tip (D106). Pure view; the link and the button both dismiss it. */
export function ChatPushHintView({
  onDismiss,
  rootRef,
}: {
  onDismiss: () => void;
  rootRef?: Ref<HTMLElement>;
}) {
  return (
    <aside
      ref={rootRef}
      aria-label={pushCopy.hint.label}
      className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-tile px-3 py-2"
    >
      <p className="text-caption text-text-primary">{pushCopy.hint.text}</p>
      <Link
        href={portalTabHref("/portal", "profile")}
        onClick={onDismiss}
        className="inline-flex min-h-control items-center text-label font-semibold text-text-primary underline"
      >
        {pushCopy.hint.link}
      </Link>
      <Button type="button" variant="text" size="sm" onClick={onDismiss}>
        {pushCopy.hint.dismiss}
      </Button>
    </aside>
  );
}
