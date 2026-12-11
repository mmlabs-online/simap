import { AI_PROMPT_MAX } from "@/lib/layout-ai/api";
import { cleanAiText } from "@/lib/validate/layout-ai";
import { isCanonicalUuid } from "@/lib/validate/uuid";
import { LAYOUT_LIMITS } from "@/lib/validate/layout";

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

const intIn = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

/** `{ w, h, baseVersion }` only. */
export function parseAiSizeSaveBody(
  body: unknown,
): { ok: true; value: { w: number; h: number; baseVersion: number } } | Fail {
  if (!isObj(body) || !hasExactKeys(body, ["w", "h", "baseVersion"])) return bad("body");
  const { w, h, baseVersion } = body;
  if (!intIn(w, 1, LAYOUT_LIMITS.grid)) return bad("w");
  if (!intIn(h, 1, LAYOUT_LIMITS.grid)) return bad("h");
  if (!intIn(baseVersion, 0, LAYOUT_LIMITS.maxVersion)) return bad("baseVersion");
  return { ok: true, value: { w, h, baseVersion } };
}

export const AI_TRIED_MAX = 5;

/** `{ runId, tried? }` only; `tried` entries are cleaned like a plan summary and empty ones dropped. */
export function parseAiGenerateBody(
  body: unknown,
): { ok: true; runId: string; tried: string[] } | Fail {
  if (!isObj(body) || !Object.hasOwn(body, "runId")) return bad("body");
  const allowed = ["runId", "tried"];
  if (!Object.keys(body).every((k) => allowed.includes(k))) return bad("body");
  if (!isCanonicalUuid(body.runId)) return bad("runId");
  const raw = Object.hasOwn(body, "tried") ? body.tried : [];
  if (!Array.isArray(raw) || raw.length > AI_TRIED_MAX) return bad("tried");
  if (!raw.every((t) => typeof t === "string")) return bad("tried");
  const tried = raw.map((t) => cleanAiText(t as string)).filter((t) => t !== "");
  return { ok: true, runId: body.runId, tried };
}
