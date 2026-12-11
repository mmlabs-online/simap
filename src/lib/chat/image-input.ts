/** Pure classification of paste and drag events for chat images (PRE-08 *Paste or drop, not upload*). Plain data in. */

export type ClipboardItemKind = { kind: string; type: string };

export type PasteClass =
  | { kind: "text" }
  | { kind: "image"; source: "items" | "files"; index: number; several: boolean };

const isImageType = (t: string) => t.startsWith("image/");

/**
 * A paste is an image paste only when the clipboard holds an image file item and no `text/plain` (OQ-216). A
 * `text/html` entry next to an image does not count as text. Safari may list the image only in `files`.
 */
export function classifyPaste({
  itemKinds,
  fileTypes,
}: {
  itemKinds: readonly ClipboardItemKind[];
  fileTypes: readonly string[];
}): PasteClass {
  if (itemKinds.some((i) => i.kind === "string" && i.type === "text/plain"))
    return { kind: "text" };
  const fromItems: number[] = [];
  itemKinds.forEach((i, n) => {
    if (i.kind === "file" && isImageType(i.type)) fromItems.push(n);
  });
  if (fromItems.length > 0) {
    return { kind: "image", source: "items", index: fromItems[0]!, several: fromItems.length > 1 };
  }
  const fromFiles: number[] = [];
  fileTypes.forEach((t, n) => {
    if (isImageType(t)) fromFiles.push(n);
  });
  if (fromFiles.length > 0) {
    return { kind: "image", source: "files", index: fromFiles[0]!, several: fromFiles.length > 1 };
  }
  return { kind: "text" };
}

export type DropClass = "attach" | "non_image" | "many" | "none";

/** One image file attaches; one other file or several files of any kind are refused; no files is not ours. */
export function classifyDrop(fileTypes: readonly string[]): DropClass {
  if (fileTypes.length === 0) return "none";
  if (fileTypes.length > 1) return "many";
  return isImageType(fileTypes[0]!) ? "attach" : "non_image";
}

/** A drag carries files when its types include "Files" (text and link drags do not). */
export function isFileDrag(types: readonly string[]): boolean {
  return types.includes("Files");
}

export type DragEvent = "enter" | "leave" | "drop" | "end" | "reset";

/** Nested enter/leave counter: the hint shows while it is above 0; drop, end and reset set it to 0. */
export function dragDepth(depth: number, event: DragEvent): number {
  if (event === "enter") return depth + 1;
  if (event === "leave") return Math.max(0, depth - 1);
  return 0;
}
