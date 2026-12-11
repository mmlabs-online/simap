import { AI_PROMPT_MAX } from "@/lib/layout-ai/api";

type Fail = { ok: false; field: string };
const bad = (field: string): Fail => ({ ok: false, field });

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const hasExactKeys = (o: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(o).length === keys.length && keys.every((k) => Object.hasOwn(o, k));
/** C0 and C1 controls other than newline and tab. */
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/;

/** CRLF/CR to LF, NFC, trimmed, 1..`AI_PROMPT_MAX` code points, no control characters except `\n` and `\t`; else null. */
export function cleanAiPrompt(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.replace(/\r\n?/g, "\n").normalize("NFC").trim();
  if (CONTROL.test(s)) return null;
  const n = Array.from(s).length;
  return n >= 1 && n <= AI_PROMPT_MAX ? s : null;
}

/** `{ prompt }` only. */
export function parseAiPromptBody(body: unknown): { ok: true; prompt: string } | Fail {
  if (!isObj(body) || !hasExactKeys(body, ["prompt"])) return bad("body");
  const prompt = cleanAiPrompt(body.prompt);
  return prompt === null ? bad("prompt") : { ok: true, prompt };
}
