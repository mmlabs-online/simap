import type { SheetPixels } from "./wardrobe-upload";

/**
 * Browser-only: decodes PNG bytes to straight RGBA. Rejects when the bytes cannot be decoded; resolves null when the
 * canvas cannot be read (privacy-hardened browsers), so the server's check is the one that counts.
 */
export async function decodeSheet(bytes: Uint8Array<ArrayBuffer>): Promise<SheetPixels | null> {
  const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }), {
    premultiplyAlpha: "none",
    colorSpaceConversion: "none",
  });
  try {
    const { width, height } = bitmap;
    const canvas =
      typeof OffscreenCanvas === "function"
        ? new OffscreenCanvas(width, height)
        : Object.assign(document.createElement("canvas"), { width, height });
    const ctx = canvas.getContext("2d", { willReadFrequently: true }) as
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null;
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0);
    return { width, height, data: ctx.getImageData(0, 0, width, height).data };
  } catch {
    return null;
  } finally {
    bitmap.close();
  }
}
