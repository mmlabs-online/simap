"use client";

import { useEffect, useRef, useState } from "react";
import { thumbBox } from "@/lib/chat/image-fit";
import { chatCopy } from "../copy/chat";
import type { ChatImages } from "./useChatImages";
import { ImageDialog } from "./ImageDialog";

/**
 * The image of a chat message: a box of the final size (from the DTO's width and height, so the list does not jump)
 * with a placeholder until the image has loaded. It asks for the bytes only when it scrolls into view.
 */
export function ImageMessage({
  messageId,
  width,
  height,
  label,
  images,
}: {
  messageId: string;
  width: number;
  height: number;
  /** The accessible name of the image button (name and time). */
  label: string;
  images?: ChatImages;
}) {
  const box = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [broken, setBroken] = useState(false);
  const request = images?.request;
  const size = thumbBox(width, height);

  useEffect(() => {
    const el = box.current;
    if (!el || !request) return;
    if (typeof IntersectionObserver === "undefined") {
      request(messageId);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          request(messageId);
          io.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [messageId, request]);

  const url = images?.url(messageId) ?? null;
  const failed = broken || images?.status(messageId) === "failed";
  const ratio = { aspectRatio: size.aspectRatio };

  return (
    <div ref={box} style={{ width: size.width, ...ratio }} className="max-w-full">
      {failed ? (
        <div
          style={ratio}
          className="flex w-full items-center justify-center rounded bg-tile p-1 text-center text-caption text-text-secondary"
        >
          {chatCopy.imageUnavailable}
        </div>
      ) : url === null ? (
        <div style={ratio} className="w-full rounded bg-tile" />
      ) : (
        <>
          <button
            ref={opener}
            type="button"
            aria-label={label}
            style={ratio}
            className="block w-full cursor-zoom-in rounded"
            onClick={(e) => {
              e.stopPropagation();
              setOpen(true);
            }}
          >
            <img
              src={url}
              alt="" // copy-ok: decorative, the button carries the name
              draggable={false}
              onError={() => setBroken(true)}
              className="size-full rounded object-contain"
            />
          </button>
          <ImageDialog
            open={open}
            src={url}
            label={label}
            openerRef={opener}
            onClose={() => setOpen(false)}
          />
        </>
      )}
    </div>
  );
}
