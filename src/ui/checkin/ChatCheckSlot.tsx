"use client";

import { useEffect, useRef } from "react";
import type { PostTokenSource } from "@/lib/chat/post-token";
import { chatCopy } from "../copy/chat";
import { createChatCheck } from "./chat-check";

/**
 * Holds the security-check widget under the message field. Empty and without height until Cloudflare asks for a
 * challenge; never `display: none`, so the widget can run.
 */
export function ChatCheckSlot({
  siteKey,
  source,
  open,
}: {
  siteKey: string;
  source: PostTokenSource;
  open: boolean;
}) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const check = createChatCheck({
      siteKey,
      element: el.current!,
      events: source,
      theme: document.documentElement.dataset.theme === "dark" ? "dark" : "light",
    });
    const detach = source.attach(check);
    return () => {
      detach();
      check.dispose();
    };
  }, [siteKey, source]);
  return (
    <div
      ref={el}
      role="group"
      aria-label={chatCopy.checkLabel}
      // The negative margin cancels the form gap while there is nothing to show.
      className={open ? undefined : "-mt-2"}
    />
  );
}
