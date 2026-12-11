import { parsePlan } from "@/lib/validate/layout-ai";
import { compilePlan } from "./compile";
import type { AiLayoutResult, AiWarning, CompileContext, CompileResult, ModelError } from "./types";

/** LAY-08 step 2: "errors go back to the model up to 2 times; items that still fail are dropped with a warning". */
export const AI_REPAIR_LIMIT = 2;

export type LastCompile = {
  readonly compiled: CompileResult;
  /** Parse issues and compile errors of that round. */
  readonly issues: readonly ModelError[];
  readonly summary: string;
};
export type RepairState = {
  readonly round: number;
  readonly ctx: CompileContext;
  readonly last: LastCompile | null;
};
export type RepairOptions = { canRepair?: boolean };
export type RepairStep =
  | { kind: "done"; result: AiLayoutResult }
  | { kind: "repair"; state: RepairState; message: string }
  | { kind: "bad_output"; field: string };

export const startRepair = (ctx: CompileContext): RepairState => ({ round: 0, ctx, last: null });

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const byRefThenCode = (a: { ref: string; code: string }, b: { ref: string; code: string }) =>
  cmp(a.ref, b.ref) || cmp(a.code, b.code);

const MAX_LINES = 20;
const MAX_BYTES = 2000;
const MORE_RESERVE = 16; // room for "\n+N more"
const bytes = (s: string) => new TextEncoder().encode(s).length;

const softLine = (w: AiWarning) => `${w.ref ?? "plan"}: ${w.code}${w.detail ? ` ${w.detail}` : ""}`;

/** One line per error `<ref>: <code> <hint>`, sorted by ref then code, soft warnings after; capped, then `+N more`. */
export function formatErrorsForModel(
  errors: readonly ModelError[],
  soft: readonly AiWarning[] = [],
): string {
  const all = [
    ...[...errors].sort(byRefThenCode).map((e) => `${e.ref}: ${e.code} ${e.hint}`),
    ...soft.map(softLine),
  ];
  const take = (budget: number) => {
    const kept: string[] = [];
    let used = 0;
    for (const line of all) {
      const next = used + bytes(line) + (kept.length > 0 ? 1 : 0);
      if (kept.length >= MAX_LINES || next > budget) break;
      kept.push(line);
      used = next;
    }
    return kept;
  };
  let kept = take(MAX_BYTES);
  if (kept.length < all.length) kept = take(MAX_BYTES - MORE_RESERVE);
  return kept.length < all.length
    ? [...kept, `+${all.length - kept.length} more`].join("\n")
    : kept.join("\n");
}

/** What the Admin sees for what was left out: a `dropped_item` per error; too few desks is its own warning (D113, Q1). */
function warningsOf(issues: readonly ModelError[]): AiWarning[] {
  return [...issues].sort(byRefThenCode).map((e): AiWarning => {
    if (e.code !== "too_few_desks") return { code: "dropped_item", ref: e.ref, detail: e.code };
    const m = /desk:(\d+) chair:(\d+)/.exec(e.hint);
    return { code: "too_few_desks", detail: `desk:${m?.[1] ?? 0} chair:${m?.[2] ?? 0}` };
  });
}

const resultOf = (last: LastCompile): AiLayoutResult => ({
  ...last.compiled.result,
  warnings: [...warningsOf(last.issues), ...last.compiled.soft],
  summary: last.summary,
});

/** Finish from the last compile without a model call; null before the first compile. */
export const finishRepair = (state: RepairState): AiLayoutResult | null =>
  state.last ? resultOf(state.last) : null;

/**
 * One round: parse the model output, compile, then either ask again (errors left and rounds left) or finish.
 * `canRepair: false` finishes with this output even with errors (deadline, aborted request). A `bad_output`
 * leaves the state alone, so the caller may `finishRepair(state)`.
 */
export function repairStep(
  state: RepairState,
  modelOutput: unknown,
  opts: RepairOptions = {},
): RepairStep {
  const parsed = parsePlan(modelOutput, state.ctx.brief, state.ctx.frame);
  if (!parsed.ok) return { kind: "bad_output", field: parsed.field };
  const compiled = compilePlan(parsed.plan, state.ctx);
  const issues: ModelError[] = [...parsed.issues, ...compiled.errors];
  const last: LastCompile = { compiled, issues, summary: parsed.plan.summary };
  if (issues.length > 0 && state.round < AI_REPAIR_LIMIT && opts.canRepair !== false) {
    return {
      kind: "repair",
      state: { round: state.round + 1, ctx: state.ctx, last },
      message: formatErrorsForModel(issues, compiled.soft),
    };
  }
  return { kind: "done", result: resultOf(last) };
}
