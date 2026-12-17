// SiLoteri kiosk art (SIM-220, D138): the export agrees with the LED and lamp constants the code paints over, the
// atlas carries it, and the review sheet `.cache/sprites/kiosk-contact.png` (git-ignored; copied into the ticket folder
// for Ming) is rewritten on every run.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { facePixels, LED_COLOURS } from "@/lib/lottery/led";
import { KIOSK_HEADROOM, KIOSK_KEY, KIOSK_LAMPS, KIOSK_LED } from "@/lib/sprites/kiosk";
import { INDEX_COLOURS, rampFor, remapRgba } from "@/lib/sprites/palette";
import type { SpriteManifest } from "@/lib/sprites/types";
import { drawPlaceholder } from "./placeholders.mjs";
import { decodePng, encodePng } from "./png.mjs";
import { blit, create, crop, fillRect, rgba, scaleNearest } from "./raster.mjs";

type Img = { w: number; h: number; data: Uint8Array };
const rgb = (h: string) => rgba(h).slice(0, 3).join(",");
const OUTLINE = "#2a3140";
// Style guide §3 colours the kiosk grid uses (outline included).
const ALLOWED = new Set(
  [
    OUTLINE,
    "#5a7bd6",
    "#4462b5",
    "#7d98e3",
    "#3a4250",
    "#262b33",
    "#4a515d",
    "#e86a5a",
    "#f2c14e",
    "#eef1f4",
    "#9ea7b2",
    "#38bdf8",
  ].map((h) => rgb(h)),
);

const manifest = JSON.parse(
  readFileSync("public/sprites/office.json", "utf8"),
) as SpriteManifest & {
  meta: { sources: Record<string, string> };
};
const atlas = decodePng(readFileSync("public/sprites/office.png")) as Img;
const art = decodePng(readFileSync(`assets/art/export/${KIOSK_KEY}.png`)) as Img;
const px = (img: Img, x: number, y: number) =>
  Array.from(img.data.subarray((y * img.w + x) * 4, (y * img.w + x) * 4 + 4));
const hex = (img: Img, x: number, y: number) => px(img, x, y).slice(0, 3).join(",");
const opaque = (img: Img, x: number, y: number) =>
  x >= 0 && y >= 0 && x < img.w && y < img.h && img.data[(y * img.w + x) * 4 + 3] > 0;
const inRect = (
  r: { x: number; y: number; w: number; h: number },
  f: (x: number, y: number) => void,
) => {
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) f(x, y);
};

describe("kiosk art export", () => {
  it("is 64x48 with alpha 0 or 255 and only palette colours", () => {
    expect([art.w, art.h]).toEqual([64, 48]);
    for (let y = 0; y < art.h; y++)
      for (let x = 0; x < art.w; x++) {
        const a = art.data[(y * art.w + x) * 4 + 3];
        expect([0, 255], `${x},${y}`).toContain(a);
        if (a === 255)
          expect(ALLOWED.has(hex(art, x, y)), `${x},${y} ${hex(art, x, y)}`).toBe(true);
      }
  });

  it("every opaque pixel touching transparency is the outline; the bottom row is opaque", () => {
    for (let y = 0; y < art.h; y++)
      for (let x = 0; x < art.w; x++) {
        if (!opaque(art, x, y)) continue;
        const edge = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ].some(([dx, dy]) => !opaque(art, x + dx, y + dy));
        if (edge) expect(hex(art, x, y), `${x},${y}`).toBe(rgb(OUTLINE));
      }
    expect(Array.from({ length: 64 }, (_, x) => opaque(art, x, 47)).some(Boolean)).toBe(true);
  });

  it("the LED window is the LED background and the lamp housings are the unlit lamp colour", () => {
    inRect(KIOSK_LED, (x, y) =>
      expect(hex(art, x, y), `${x},${y}`).toBe(rgb(LED_COLOURS.background)),
    );
    for (const l of KIOSK_LAMPS)
      inRect(l, (x, y) => expect(hex(art, x, y), `${x},${y}`).toBe(rgb(LED_COLOURS.lampOff)));
  });
});

describe("kiosk art in the atlas", () => {
  it("office.json has the export frame 64x48 with anchor [0, -headroom] and the same pixels", () => {
    const f = manifest.frames[KIOSK_KEY];
    expect(manifest.meta.sources[KIOSK_KEY]).toBe("export");
    expect([f.w, f.h]).toEqual([64, 48]);
    expect(f.anchor).toEqual([0, -KIOSK_HEADROOM]);
    const cut = crop(atlas, f.x, f.y, f.w, f.h) as Img;
    expect(Buffer.from(cut.data).equals(Buffer.from(art.data))).toBe(true);
  });
});

describe("kiosk contact sheet", () => {
  it("writes .cache/sprites/kiosk-contact.png", () => {
    const registry = JSON.parse(readFileSync("src/lib/sprites/keys.json", "utf8"));
    const placeholder = drawPlaceholder(KIOSK_KEY, registry[KIOSK_KEY]).img as Img;
    const cut = (key: string): Img => {
      const f = manifest.frames[key];
      return crop(atlas, f.x, f.y, f.w, f.h) as Img;
    };
    const person = create(32, 32) as Img;
    const body = cut("avatar.body.stand.s");
    const shirt = cut("avatar.shirt.stand.s");
    const head = cut("avatar.head.s");
    const ramp = (img: Img, colour: string) => {
      const r = rampFor(colour);
      if (r) remapRgba(img.data as never, INDEX_COLOURS, r);
    };
    ramp(body, "#c9a27a");
    ramp(shirt, "#14b8a6");
    ramp(head, "#c9a27a");
    blit(person, body, 0, 0);
    blit(person, shirt, 0, 0);
    const headAt = manifest.frames["avatar.body.stand.s"].head ?? [8, 1];
    blit(person, head, headAt[0], headAt[1]);

    const withFace = (
      led: { top: string; bottom: string } | null,
      lamps: boolean[],
      tint = false,
    ) => {
      const k = create(64, 48) as Img;
      blit(k, art, 0, 0);
      if (tint) {
        const t = rgba("#202a3a");
        for (let i = 0; i < k.data.length; i += 4)
          if (k.data[i + 3])
            for (let c = 0; c < 3; c++)
              k.data[i + c] = Math.round(k.data[i + c] * 0.8 + t[c] * 0.2);
      }
      for (const p of facePixels({ led, lamps })) fillRect(k, p.x, p.y, 1, 1, p.colour);
      return k;
    };
    const faces: [{ top: string; bottom: string } | null, boolean[]][] = [
      [{ top: "1,250", bottom: "3:41:12" }, [true, false, true]],
      [{ top: "99.9M", bottom: "05:09" }, [false, true, false]],
      [{ top: "---", bottom: "59:59" }, [true, true, true]],
      [null, [false, false, false]],
    ];
    const W = 8 + 4 * 72;
    const sheet = create(W, 8 + 48 + 8 + 48 + 8 + 48 + 8) as Img;
    fillRect(sheet, 0, 0, sheet.w, sheet.h, "#d9dee5");
    blit(sheet, art, 8, 8);
    blit(sheet, placeholder, 80, 8);
    blit(sheet, cut("desk.single.s"), 152, 8 + 48 - 53 + 21 - 16);
    blit(sheet, person, 232, 8 + 16);
    faces.forEach(([led, lamps], i) => {
      blit(sheet, withFace(led, lamps), 8 + i * 72, 64);
      blit(sheet, withFace(led, lamps, true), 8 + i * 72, 120);
    });
    const out = scaleNearest(sheet, 4) as Img;
    mkdirSync(".cache/sprites", { recursive: true });
    const png = encodePng(out);
    writeFileSync(".cache/sprites/kiosk-contact.png", png);
    expect(png.length).toBeGreaterThan(1000);
  });
});
