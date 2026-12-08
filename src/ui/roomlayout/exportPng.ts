import type { SeatView } from "@/lib/sprites/layout";
import { exportFileName, exportZoom } from "@/lib/sprites/export";
import type { DrawList } from "@/lib/sprites/placement";
import type { Atlas } from "./loadAtlas";
import { paintExport } from "./paint";

/** Paints the room on an offscreen canvas and downloads it as `<roomCode>.png`. Never throws. */
export async function downloadRoomPng(
  roomCode: string,
  atlas: Atlas,
  list: DrawList,
  views: Readonly<Record<string, SeatView>>,
  images?: (src: string, version: number) => CanvasImageSource | null,
): Promise<"ok" | "failed"> {
  try {
    const zoom = exportZoom(list.bounds);
    if (zoom === null) return "failed";
    const canvas = document.createElement("canvas");
    if (!paintExport(canvas, atlas, list, zoom, views, images)) return "failed";
    // A canvas tainted by a cross-origin image throws a SecurityError here.
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) return "failed";
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = exportFileName(roomCode);
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Revoked after the browser has started the download.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return "ok";
  } catch {
    return "failed";
  }
}
