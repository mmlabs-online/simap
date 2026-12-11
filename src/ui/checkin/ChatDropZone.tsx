"use client";

import { useEffect, useReducer, useRef, type DragEvent, type ReactNode } from "react";
import { classifyDrop, dragDepth, isFileDrag } from "@/lib/chat/image-input";
import { chatCopy } from "../copy/chat";

/** The dashed outline over the panel while a file is dragged over it. Never takes pointer events. */
export function DropHint() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-lg border-2 border-dashed border-border-strong bg-surface/80 text-label font-semibold text-text-primary"
    >
      {chatCopy.imageDropHint}
    </div>
  );
}

const isFiles = (e: { dataTransfer: DataTransfer | null }) =>
  e.dataTransfer !== null && isFileDrag(Array.from(e.dataTransfer.types));

/**
 * The drop target of the open room's chat panel (PRE-08 *Drag and drop*). Only file drags are handled; text and link
 * drags behave as the browser does. While `shown`, a window guard stops the browser from opening a file dropped
 * outside the panel.
 */
export function ChatDropZone({
  shown,
  enabled,
  onFile,
  onRefuse,
  children,
}: {
  /** The chat panel is on screen. */
  shown: boolean;
  /** The composer can post; false = no hint and no attach, but the browser is still kept from navigating. */
  enabled: boolean;
  onFile: (file: File) => void;
  onRefuse: (notice: string) => void;
  children: ReactNode;
}) {
  const [depth, dispatch] = useReducer(dragDepth, 0);
  const active = useRef(enabled);
  active.current = enabled;

  useEffect(() => {
    if (!shown) return;
    const guard = (e: globalThis.DragEvent) => {
      if (isFiles(e as { dataTransfer: DataTransfer | null })) e.preventDefault();
    };
    const reset = () => dispatch("reset");
    window.addEventListener("dragover", guard);
    window.addEventListener("drop", guard);
    window.addEventListener("dragend", reset);
    window.addEventListener("blur", reset);
    document.addEventListener("visibilitychange", reset);
    return () => {
      window.removeEventListener("dragover", guard);
      window.removeEventListener("drop", guard);
      window.removeEventListener("dragend", reset);
      window.removeEventListener("blur", reset);
      document.removeEventListener("visibilitychange", reset);
      reset();
    };
  }, [shown]);

  const onEnter = (e: DragEvent) => {
    if (!enabled || !isFiles(e)) return;
    e.preventDefault();
    dispatch("enter");
  };
  const onOver = (e: DragEvent) => {
    if (!isFiles(e)) return;
    e.preventDefault();
    if (enabled) e.dataTransfer.dropEffect = "copy";
  };
  const onLeave = (e: DragEvent) => {
    if (!enabled || !isFiles(e)) return;
    dispatch("leave");
  };
  const onDrop = (e: DragEvent) => {
    if (!isFiles(e)) return;
    e.preventDefault();
    dispatch("drop");
    if (!enabled) return;
    const files = Array.from(e.dataTransfer.files);
    const kind = classifyDrop(files.map((f) => f.type));
    if (kind === "attach") onFile(files[0]!);
    else if (kind === "non_image") onRefuse(chatCopy.imageNotImage);
    else if (kind === "many") onRefuse(chatCopy.imageDropOne);
  };

  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col"
      onDragEnter={onEnter}
      onDragOver={onOver}
      onDragLeave={onLeave}
      onDrop={onDrop}
    >
      {children}
      {enabled && depth > 0 && <DropHint />}
    </div>
  );
}
