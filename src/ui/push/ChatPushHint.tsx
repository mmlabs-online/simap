"use client";

import { useEffect, useRef, useState } from "react";
import { readHintDismissed, showPushHint, writeHintDismissed } from "@/lib/push/hint";
import { ChatPushHintView } from "./ChatPushHintView";
import { usePushOptIn } from "./usePushOptIn";

function ActiveHint({ onDismiss }: { onDismiss: () => void }) {
  const { status } = usePushOptIn();
  const root = useRef<HTMLElement>(null);
  if (!showPushHint({ status, dismissed: false })) return null;
  const dismissAndFocus = () => {
    // The button path: keep focus in the chat. The link path navigates away, so focus is moot there.
    const parent = root.current?.parentElement;
    (
      parent?.querySelector<HTMLElement>("textarea") ??
      parent?.querySelector<HTMLElement>('[role="region"]')
    )?.focus();
    onDismiss();
  };
  return <ChatPushHintView onDismiss={dismissAndFocus} rootRef={root} />;
}

/** The one-time chat hint (D106): only while push is off for this browser and not dismissed. Reads the flag before touching push state. */
export function ChatPushHint() {
  const [dismissed, setDismissed] = useState<boolean | null>(null);
  useEffect(() => setDismissed(readHintDismissed(() => window.localStorage)), []);
  if (dismissed !== false) return null;
  return (
    <ActiveHint
      onDismiss={() => {
        writeHintDismissed(() => window.localStorage);
        setDismissed(true);
      }}
    />
  );
}
