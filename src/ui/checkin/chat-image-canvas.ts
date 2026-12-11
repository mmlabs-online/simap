export type ChatRendered = {
  encode(type: "png" | "jpeg", quality?: number): Promise<Uint8Array | null>;
};

export type ChatImageSource = {
  width: number;
  height: number;
  close(): void;
  render(width: number, height: number): Promise<ChatRendered | null>;
};

export type ChatImageConverter = { decode(file: Blob): Promise<ChatImageSource | null> };

type Canvas = OffscreenCanvas | HTMLCanvasElement;
type Ctx = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

function makeCanvas(w: number, h: number): Canvas {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function context(c: Canvas): Ctx | null {
  const ctx = c.getContext("2d") as Ctx | null;
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
  }
  return ctx;
}

async function toBytes(c: Canvas, type: string, quality?: number) {
  const blob =
    "convertToBlob" in c
      ? await c.convertToBlob({ type, quality })
      : await new Promise<Blob | null>((r) => c.toBlob(r, type, quality));
  return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
}

function sourceOf(
  image: CanvasImageSource,
  width: number,
  height: number,
  close: () => void,
): ChatImageSource {
  return {
    width,
    height,
    close,
    async render(w, h) {
      // A fresh canvas holds only pixels: EXIF, XMP and other metadata of the input are gone.
      const canvas = makeCanvas(w, h);
      const ctx = context(canvas);
      if (!ctx) return null;
      ctx.drawImage(image, 0, 0, width, height, 0, 0, w, h);
      return {
        async encode(type, quality) {
          if (type === "png") return toBytes(canvas, "image/png");
          // JPEG has no alpha: put the image on white first
          const flat = makeCanvas(w, h);
          const flatCtx = context(flat);
          if (!flatCtx) return null;
          flatCtx.fillStyle = "white";
          flatCtx.fillRect(0, 0, w, h);
          flatCtx.drawImage(canvas, 0, 0);
          return toBytes(flat, "image/jpeg", quality);
        },
      };
    },
  };
}

async function viaBitmap(file: Blob): Promise<ChatImageSource | null> {
  try {
    // EXIF orientation is applied here (the only rotation mechanism; never rotate by hand)
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    return sourceOf(bmp, bmp.width, bmp.height, () => bmp.close());
  } catch {
    return null;
  }
}

async function viaImage(file: Blob): Promise<ChatImageSource | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return sourceOf(img, img.naturalWidth, img.naturalHeight, () => {});
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Browser adapter: decodes a pasted or dropped file and redraws it. Only canvas-encoded bytes ever leave it. */
export const chatCanvasConverter: ChatImageConverter = {
  async decode(file) {
    // let the "Preparing" label paint before the heavy work
    await new Promise((r) => setTimeout(r, 0));
    return (await viaBitmap(file)) ?? (await viaImage(file));
  },
};
