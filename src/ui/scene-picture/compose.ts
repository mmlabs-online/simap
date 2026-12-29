/** Paints a scene picture (PRE-17): the art from what the map shows, then the paper frame and the words. */
import { FRAME, pictureArea, pictureLayout, type PictureLayout } from "@/lib/scene-picture/frame";
import { nameLines, shorten } from "@/lib/scene-picture/text";
import { opsRect } from "@/lib/sprites/depth";
import { PICTURE_COLOURS } from "@/lib/sprites/picture-colours";
import { paintRoom, paintWalkers } from "../roomlayout/paint";
import type { SceneCast } from "../roomlayout/useSceneCast";

export type ComposeEnv = {
  createCanvas: () => HTMLCanvasElement;
  fontFamily: () => string;
  /** Resolves once the font is ready for these letters; a failure falls back to the system font. */
  loadFont: (font: string, text: string) => Promise<unknown>;
};

/** How long the words wait for the app font. */
const FONT_WAIT_MS = 3000;

export const browserEnv: ComposeEnv = {
  createCanvas: () => document.createElement("canvas"),
  fontFamily: () => getComputedStyle(document.body).fontFamily,
  loadFont: (font, text) => document.fonts.load(font, text),
};

/** The art, frozen at the flash, and the words that go with it. */
export type Art = {
  canvas: HTMLCanvasElement;
  layout: PictureLayout;
  /** Where the floor starts inside the art, in picture px. */
  floorTop: number;
  /** Left to right; `x` is the middle of the member's place, in picture px. */
  members: readonly { x: number; name: string }[];
  itemName: string;
};

/** Paints the art before returning, so nothing that changes afterwards is in the picture. Null when it cannot. */
export function paintArt(cast: SceneCast, env: ComposeEnv = browserEnv): Art | null {
  try {
    const sceneBox = opsRect(cast.scene.ops);
    if (!sceneBox) return null;
    const area = pictureArea(sceneBox, opsRect(cast.people.flatMap((p) => p.ops)));
    const layout = pictureLayout(area, false);
    if (!layout) return null;
    const { scale } = layout;
    const room = env.createCanvas();
    const walkers = env.createCanvas();
    const list = { ...cast.scene, bounds: area };
    if (!paintRoom(room, cast.atlas, list, scale, env.createCanvas, cast.images)) return null;
    const painted = paintWalkers(walkers, cast.atlas, area, scale, cast.people, env.createCanvas, {
      images: cast.images,
    });
    const canvas = env.createCanvas();
    canvas.width = layout.art.w;
    canvas.height = layout.art.h;
    const ctx = canvas.getContext("2d");
    if (!painted || !ctx) return null;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(room, 0, 0);
    ctx.drawImage(walkers, 0, 0);
    return {
      canvas,
      layout,
      floorTop: (sceneBox.y + sceneBox.h - FRAME.floor - area.y) * scale,
      members: cast.members.map((m) => ({ name: m.name, x: (m.x - area.x) * scale })),
      itemName: cast.itemName,
    };
  } catch {
    return null;
  }
}

const font = (weight: number, px: number, family: string) => `${weight} ${px}px ${family}`;

/** The whole picture on `canvas`. False without a 2D context. */
export function drawPicture(
  canvas: HTMLCanvasElement,
  art: Art,
  o: { names: boolean; date: string; family: string },
): boolean {
  // The art does not move with the names, so its layout stands for both.
  const { scale, width, art: box } = art.layout;
  const captionTop = art.layout.captionTop + (o.names ? FRAME.names * scale : 0);
  const height = captionTop + FRAME.caption * scale;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = PICTURE_COLOURS.edge;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = PICTURE_COLOURS.paper;
  ctx.fillRect(scale, scale, width - 2 * scale, height - 2 * scale);
  ctx.fillStyle = PICTURE_COLOURS.rule;
  ctx.fillRect(box.x - scale, box.y - scale, box.w + 2 * scale, box.h + 2 * scale);
  ctx.fillStyle = PICTURE_COLOURS.backdrop;
  ctx.fillRect(box.x, box.y, box.w, box.h);
  ctx.fillStyle = PICTURE_COLOURS.floor;
  ctx.fillRect(box.x, box.y + art.floorTop, box.w, box.h - art.floorTop);
  ctx.drawImage(art.canvas, box.x, box.y);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const measure = (text: string) => ctx.measureText(text).width;
  if (o.names) {
    const top = box.y + box.h;
    ctx.font = font(700, FRAME.nameSize * scale, o.family);
    ctx.fillStyle = PICTURE_COLOURS.ink;
    for (const m of art.members) {
      const lines = nameLines(m.name, FRAME.nameColumn * scale, measure);
      // One or two lines, in the middle of the strip either way.
      const first = FRAME.names / 2 - ((lines.length - 1) * FRAME.nameLine) / 2;
      lines.forEach((line, i) =>
        ctx.fillText(line, m.x + box.x, top + (first + i * FRAME.nameLine) * scale),
      );
    }
  }
  const room = width - 4 * FRAME.side * scale;
  ctx.font = font(700, FRAME.titleSize * scale, o.family);
  ctx.fillStyle = PICTURE_COLOURS.title;
  ctx.fillText(shorten(art.itemName, room, measure), width / 2, captionTop + FRAME.titleY * scale);
  ctx.font = font(500, FRAME.dateSize * scale, o.family);
  ctx.fillStyle = PICTURE_COLOURS.ink;
  ctx.fillText(o.date, width / 2, captionTop + FRAME.dateY * scale);
  return true;
}

export type Pictures = { off: Blob; on: Blob };

const toPng = (canvas: HTMLCanvasElement) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));

async function fontsReady(art: Art, date: string, family: string, env: ComposeEnv): Promise<void> {
  const text = [art.itemName, date, ...art.members.map((m) => m.name)].join(" ").normalize("NFC");
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    Promise.all(
      [700, 500].map((w) => env.loadFont(font(w, FRAME.titleSize, family), `${text}…`)),
    ).catch(() => {}),
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, FONT_WAIT_MS);
    }),
  ]);
  clearTimeout(timer);
}

/** Both PNGs, names off and on, so that neither the switch nor Copy has to wait. Null when they cannot be made. */
export async function makePictures(
  art: Art,
  date: string,
  env: ComposeEnv = browserEnv,
): Promise<Pictures | null> {
  try {
    const family = env.fontFamily();
    await fontsReady(art, date, family, env);
    const draw = (names: boolean) => {
      const canvas = env.createCanvas();
      // A canvas tainted by a cross-origin image makes `toBlob` throw a SecurityError.
      return drawPicture(canvas, art, { names, date, family }) ? toPng(canvas) : null;
    };
    const [off, on] = await Promise.all([draw(false), draw(true)]);
    return off && on ? { off, on } : null;
  } catch {
    return null;
  }
}

/** Loads the app font early, so the first picture does not wait for it. */
export function warmFont(env: ComposeEnv = browserEnv): void {
  const family = env.fontFamily();
  for (const w of [700, 500])
    void Promise.resolve(env.loadFont(font(w, FRAME.titleSize, family), "ệ")).catch(() => {});
}
