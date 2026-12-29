/** The words on a scene picture (PRE-17) and its file name. Pure code. */

/** The width of a text in the font it will be drawn in. */
export type Measure = (text: string) => number;

const DOTS = "…";
const segmenter = new Intl.Segmenter("vi");
/** What a reader sees as one letter: a letter is never cut from its marks. */
const letters = (text: string) => [...segmenter.segment(text)].map((s) => s.segment);
const clean = (text: string) => text.normalize("NFC").trim().replace(/\s+/g, " ");

/** `text` in `max`, cut at the end with an ellipsis when it is wider. */
export function shorten(text: string, max: number, measure: Measure): string {
  const value = clean(text);
  if (measure(value) <= max) return value;
  const all = letters(value);
  let n = all.length - 1;
  const cut = () => `${all.slice(0, n).join("").trimEnd()}${DOTS}`;
  while (n > 0 && measure(cut()) > max) n -= 1;
  return cut();
}

/**
 * A name on up to two lines. The lines are balanced, so a Vietnamese given name of two words stays together. A name too
 * long for two lines keeps its start and its last words, which are what people call each other.
 */
export function nameLines(name: string, max: number, measure: Measure): string[] {
  const value = clean(name);
  if (value === "") return [];
  if (measure(value) <= max) return [value];
  const words = value.split(" ");
  if (words.length === 1) return [shorten(value, max, measure)];
  const splits = words
    .slice(1)
    .map((_, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")]);
  const fitting = splits
    .map((lines) => ({ lines, widest: Math.max(...lines.map(measure)) }))
    .filter((s) => s.widest <= max)
    .sort((a, b) => a.widest - b.widest);
  if (fitting.length > 0) return fitting[0].lines;
  let n = 1;
  while (n < words.length - 1 && measure(words.slice(0, n + 1).join(" ")) <= max) n += 1;
  const first = shorten(words.slice(0, n).join(" "), max, measure);
  let from = n;
  const tail = () => `${DOTS} ${words.slice(from).join(" ")}`;
  while (from < words.length - 1 && measure(tail()) > max) from += 1;
  // Nothing dropped needs no ellipsis (the rest did not fit because the first word was cut).
  const rest = from === n ? words.slice(from).join(" ") : tail();
  return [first, shorten(rest, max, measure)];
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const UTC7_MS = 7 * 60 * 60 * 1000;

/** The day in UTC+7: `label` for the picture ("29 Dec 2026"), `iso` for the file name. */
export function pictureDate(ms: number): { label: string; iso: string } {
  const d = new Date(ms + UTC7_MS);
  return {
    label: `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`,
    iso: d.toISOString().slice(0, 10),
  };
}

const FILE_NAME_MAX = 80;
// Characters Windows, macOS or Android refuse in a file name, and control and direction characters.
const NOT_IN_FILE_NAMES = /[\\/:*?"<>|\p{Cc}\p{Cf}]/gu;

/** `<scene name> <YYYY-MM-DD>.png`, at most 80 characters with the date kept. */
export function pictureFileName(scene: string, iso: string): string {
  const tail = ` ${iso}.png`;
  let name = "";
  for (const letter of letters(clean(scene.replace(NOT_IN_FILE_NAMES, "-")))) {
    if (name.length + letter.length > FILE_NAME_MAX - tail.length) break;
    name += letter;
  }
  name = name.replace(/^[. ]+|[. ]+$/g, "");
  return `${name || "picture"}${tail}`;
}
