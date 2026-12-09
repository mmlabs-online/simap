export type SubmitOutcome = "success" | "refused" | "unknown";

/** D168: a definite answer (2xx or a 4xx refusal) ends the request; a network error, an access error or a 5xx may have written. */
export function submitOutcome(
  r: { ok: true } | { ok: false; status: number | null },
): SubmitOutcome {
  if (r.ok) return "success";
  return r.status !== null && r.status >= 400 && r.status < 500 ? "refused" : "unknown";
}

/** A new id after a definite answer; the same id after an unknown outcome so a retry replays the first write. */
export function nextRequestId(current: string, outcome: SubmitOutcome, gen: () => string): string {
  return outcome === "unknown" ? current : gen();
}
