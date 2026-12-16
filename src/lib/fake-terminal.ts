import { isTypingTarget } from "@/lib/sprites/move-input";

/** One coloured run of a fake terminal line. `was` renders red, `now` green, `prompt` as the shell prompt. */
export type TerminalPart = { text: string; tone?: "prompt" | "was" | "now" };
export type TerminalLine = {
  kind: "command" | "warning" | "subset" | "cursor";
  parts: TerminalPart[];
};

/** A fake font file: its base name and the sizes (KB) before and after each of the three subset outputs. */
export type TerminalFile = { name: string; was: number; nows: [number, number, number] };

/** Everything visible comes from here (copy lives in the UI layer, D36); this module only orders and formats. */
export type TerminalData = {
  prompt: string;
  pid: number;
  /** The pool of property names, one warning line each, in order. */
  props: readonly string[];
  files: readonly TerminalFile[];
  command: (file: string) => string;
  warning: (pid: number, prop: string) => string;
  /** `[text before the was size, text between the sizes, text after the now size]`. */
  subset: (from: string, to: string) => [string, string, string];
  /** The output file name suffixes after `<name>-subset`. */
  outputs: readonly [string, string, string];
};

/** "281.34 KB", trailing zeros trimmed. */
export function formatKb(n: number): string {
  return `${Number(n.toFixed(2))} KB`;
}

/** The file of a round; the list wraps, so any integer round is safe. */
export function fileOfRound(round: number, files: readonly TerminalFile[]): TerminalFile {
  const n = files.length;
  const r = Number.isFinite(round) ? Math.trunc(round) : 0;
  return files[((r % n) + n) % n];
}

/** One round of the fake install: prompt + command, the warnings, three subset lines, the next prompt. */
export function buildRound(round: number, data: TerminalData): TerminalLine[] {
  const file = fileOfRound(round, data.files);
  const input = `${file.name}.ttf`;
  const prompt: TerminalPart = { text: data.prompt, tone: "prompt" };
  const lines: TerminalLine[] = [
    { kind: "command", parts: [prompt, { text: ` ${data.command(input)}` }] },
  ];
  for (const prop of data.props) {
    lines.push({ kind: "warning", parts: [{ text: data.warning(data.pid, prop) }] });
  }
  data.outputs.forEach((suffix, i) => {
    const [before, between, after] = data.subset(input, `${file.name}-subset${suffix}`);
    lines.push({
      kind: "subset",
      parts: [
        { text: before },
        { text: formatKb(file.was), tone: "was" },
        { text: between },
        { text: formatKb(file.nows[i]), tone: "now" },
        { text: after },
      ],
    });
  });
  lines.push({ kind: "cursor", parts: [prompt] });
  return lines;
}

export const TYPE_MS = 55;
export const ROUND_PAUSE_MS = 2500;
const WARNING_MS = 45;
const SUBSET_MS = 450;

const lineText = (l: TerminalLine) => l.parts.map((p) => p.text).join("");

/**
 * When each line appears, in ms from the start of the round. The command line is there at 0 and is typed over
 * `TYPE_MS` per character; reduced motion shows every line at once.
 */
export function revealPlan(lines: readonly TerminalLine[], reduced: boolean): number[] {
  if (reduced) return lines.map(() => 0);
  const at: number[] = [];
  let t = 0;
  lines.forEach((l, i) => {
    if (i === 0) t = lineText(l).length * TYPE_MS + 400;
    else t += l.kind === "warning" ? WARNING_MS : l.kind === "subset" ? SUBSET_MS : 500;
    at.push(i === 0 ? 0 : t);
  });
  return at;
}

type KeyEventLike = {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  repeat: boolean;
  target: unknown;
};

/** Backtick toggles the lights, except with a modifier, on key repeat or while typing in a field. */
export function lightsKeyAction(e: KeyEventLike): "toggle" | "ignore" {
  if (e.key !== "`" || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return "ignore";
  return isTypingTarget(e.target) ? "ignore" : "toggle";
}
