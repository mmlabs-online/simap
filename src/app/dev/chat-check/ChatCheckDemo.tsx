"use client";

import { useCallback, useMemo, useState } from "react";
import { createPostTokenSource } from "@/lib/chat/post-token";
import { ChatComposer } from "@/ui/checkin/ChatComposer";
import { useChatComposer } from "@/ui/checkin/useChatComposer";

const SITE_KEY = "3x00000000000000000000FF";

export function ChatCheckDemo({ refused }: { refused: boolean }) {
  const [open, setOpen] = useState(false);
  const tokens = useMemo(() => createPostTokenSource({ onChallenge: setOpen }), []);
  const post = useCallback(
    async () =>
      refused
        ? ({ ok: false, code: "chat_check_failed" } as const)
        : ({ ok: true, value: null } as const),
    [refused],
  );
  const onNotCheckedIn = useCallback(() => {}, []);
  const composer = useChatComposer({
    roomId: "demo",
    post,
    postImage: post,
    onNotCheckedIn,
    tokens,
  });
  return (
    <main className="mx-auto flex h-dvh max-w-md flex-col justify-end p-4">
      <ChatComposer
        {...composer}
        mode="compose"
        check={{ siteKey: SITE_KEY, source: tokens, open }}
      />
    </main>
  );
}
