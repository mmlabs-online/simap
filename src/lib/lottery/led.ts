import { KIOSK_BOARD, KIOSK_FACE, KIOSK_LAMPS, KIOSK_LED, LED_COLOURS } from "@/lib/sprites/kiosk";

export { LED_COLOURS };

/** 3 x 5 glyphs (":" and "." are 1 wide); "#" is a lit pixel. */
const GLYPHS: Record<string, readonly string[]> = {
  "0": ["###", "#.#", "#.#", "#.#", "###"],
  "1": [".#.", "##.", ".#.", ".#.", "###"],
  "2": ["###", "..#", "###", "#..", "###"],
  "3": ["###", "..#", "###", "..#", "###"],
  "4": ["#.#", "#.#", "###", "..#", "..#"],
  "5": ["###", "#..", "###", "..#", "###"],
  "6": ["###", "#..", "###", "#.#", "###"],
  "7": ["###", "..#", "..#", "..#", "..#"],
  "8": ["###", "#.#", "###", "#.#", "###"],
  "9": ["###", "#.#", "###", "..#", "###"],
  K: ["#.#", "#.#", "##.", "#.#", "#.#"],
  M: ["#.#", "###", "###", "#.#", "#.#"],
  h: ["#..", "#..", "###", "#.#", "#.#"],
  "-": ["...", "...", "###", "...", "..."],
  ".": [".", ".", ".", ".", "#"],
  ":": [".", "#", ".", "#", "."],
};

export type Px = { x: number; y: number };
export type ColouredPx = Px & { colour: string };

/** The lit pixels of a text on a 5-row grid (1 px between glyphs) and its width. Throws on an unknown character. */
export function textPixels(text: string): { w: number; on: Px[] } {
  const on: Px[] = [];
  let x = 0;
  for (const ch of text) {
    const g = GLYPHS[ch];
    if (!g) throw new Error(`No LED glyph for "${ch}"`);
    g.forEach((row, y) => {
      for (let i = 0; i < row.length; i++) if (row[i] === "#") on.push({ x: x + i, y });
    });
    x += g[0].length + 1;
  }
  return { w: Math.max(0, x - 1), on };
}

/** "999", "1K", "1.2K", "99.9K", "100K", "1M", "99.9M": cut down (never overstates); bad input is "0". */
export function compactJackpot(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0";
  const v = Math.floor(n);
  if (v < 1000) return String(v);
  const [unit, letter] = v < 1_000_000 ? [1000, "K"] : [1_000_000, "M"];
  const tenths = Math.floor(v / (unit / 10));
  if (tenths >= 1000) return `${Math.floor(v / unit)}${letter}`;
  const dec = tenths % 10;
  return `${Math.floor(tenths / 10)}${dec ? `.${dec}` : ""}${letter}`;
}

const two = (n: number) => String(n).padStart(2, "0");

/** "1:05", "0:01" (seconds round up), "3h59" from one hour; "0:00" at or below 0. */
export function countdownText(ms: number): string {
  const s = Math.ceil(ms / 1000);
  if (!(s > 0)) return "0:00";
  if (s >= 3600) return `${Math.floor(s / 3600)}h${two(Math.floor((s % 3600) / 60))}`;
  return `${Math.floor(s / 60)}:${two(s % 60)}`;
}

/** "16:00": the UTC+7 clock time of an ISO instant ("--:--" when unparseable). */
export function utc7Clock(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "--:--";
  return new Date(t + 7 * 3_600_000).toISOString().slice(11, 16);
}

export type KioskFace = { led: string | null; lamps: readonly boolean[] };

/** The pixels the code paints over the kiosk art, relative to `KIOSK_FACE`: the LED window with its text, then the lamps. */
export function facePixels(face: KioskFace): ColouredPx[] {
  const out: ColouredPx[] = [];
  const ox = -KIOSK_FACE.x;
  const oy = -KIOSK_FACE.y;
  for (let y = 0; y < KIOSK_LED.h; y++)
    for (let x = 0; x < KIOSK_LED.w; x++)
      out.push({
        x: KIOSK_LED.x + x + ox,
        y: KIOSK_LED.y + y + oy,
        colour: LED_COLOURS.background,
      });
  if (face.led !== null) {
    const t = textPixels(face.led);
    const x0 = KIOSK_LED.x + Math.floor((KIOSK_LED.w - t.w) / 2);
    const y0 = KIOSK_LED.y + Math.floor((KIOSK_LED.h - 5) / 2);
    for (const p of t.on)
      out.push({ x: x0 + p.x + ox, y: y0 + p.y + oy, colour: LED_COLOURS.text });
  }
  KIOSK_LAMPS.forEach((l, i) => {
    const colour = face.lamps[i] ? LED_COLOURS.lampOn[i % 2] : LED_COLOURS.lampOff;
    for (let y = 0; y < l.h; y++)
      for (let x = 0; x < l.w; x++) out.push({ x: l.x + x + ox, y: l.y + y + oy, colour });
  });
  return out;
}

/** The lit pixels of the three rolling digits on the board (`KIOSK_BOARD`), each digit drawn at 2x. */
export function boardPixels(digits: readonly string[]): Px[] {
  const scale = 2;
  const w = digits.length * 3 * scale + (digits.length - 1) * scale;
  const x0 = Math.floor((KIOSK_BOARD.w - w) / 2);
  const y0 = Math.floor((KIOSK_BOARD.h - 5 * scale) / 2);
  const out: Px[] = [];
  digits.forEach((d, i) => {
    for (const p of textPixels(d).on)
      for (let dy = 0; dy < scale; dy++)
        for (let dx = 0; dx < scale; dx++)
          out.push({ x: x0 + i * 4 * scale + p.x * scale + dx, y: y0 + p.y * scale + dy });
  });
  return out;
}
