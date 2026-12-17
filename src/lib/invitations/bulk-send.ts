import type { AuthError } from "@/lib/identity/types";
import type { PreviewRow, PreviewStatus } from "./bulk-preview";
import { BULK_ROLE } from "./roles";

export const BULK_GAP_MS = 500;
export const BULK_MAX_RETRIES = 3;
export const RETRY_AFTER_FALLBACK_S = 30;
/** Longest single wait for one 429; a longer `Retry-After` stops the batch instead of pausing it. */
export const BULK_MAX_WAIT_S = 300;
/** A refusal that affects every row: the run stops and the rest is "Not sent". */
export const BATCH_STOP_CODES: readonly string[] = [
  "session_invalid",
  "org_invite_unavailable",
  "org_access_denied",
  "origin_not_allowed",
  "network",
  "invitation_limit_reached",
];

export type RowStatus =
  | "queued"
  | "sending"
  | "waiting"
  | "sent"
  | "sentNotRecorded"
  | "skipped"
  | "refused"
  | "rateLimited"
  | "notSent";

export type BulkRow = {
  key: number;
  raw: string;
  email: string | null;
  status: RowStatus;
  /** skipped: why. */
  reason?: Exclude<PreviewStatus, "will">;
  /** refused: the Identity error code. */
  code?: string;
  expiresAt?: string;
};

export type RowEvent =
  | { type: "sending"; key: number }
  | { type: "waiting"; key: number; seconds: number }
  | { type: "sent"; key: number; expiresAt: string; recorded: boolean }
  | { type: "refused"; key: number; code: string }
  | { type: "rateLimited"; key: number }
  | { type: "notSent"; key: number }
  | { type: "stopped"; code: string };

export type RecordValue = {
  email: string;
  role: typeof BULK_ROLE;
  identityInvitationId: string;
  expiresAt: string;
  batch: string;
};

export type RunDeps = {
  /** Rows to send, in order (only rows with an address). */
  items: readonly { key: number; email: string }[];
  batch: string;
  invite: (email: string, signal: AbortSignal) => Promise<{ id: string; expiresAt: string }>;
  record: (v: RecordValue) => Promise<{ ok: boolean }>;
  now: () => number;
  /** Resolves after `ms`, or earlier when `signal` aborts. */
  sleep: (ms: number, signal: AbortSignal) => Promise<void>;
  signal: AbortSignal;
  onEvent: (e: RowEvent) => void;
};

const codeOf = (e: unknown): { code: string; retryAfterSeconds?: number } => {
  const x = e as Partial<AuthError> | null;
  return typeof x?.code === "string"
    ? { code: x.code, retryAfterSeconds: x.retryAfterSeconds }
    : { code: "unknown" };
};

/**
 * Sends one invitation at a time, at least `BULK_GAP_MS` after the previous Identity call ended. Each 201 is
 * recorded once. A 429 waits `Retry-After` and retries that row (up to `BULK_MAX_RETRIES`); a `Retry-After`
 * above `BULK_MAX_WAIT_S` does not wait: the row is "rate limited" and the batch stops. A batch-wide
 * refusal or an abort marks the rest "not sent". Never logs (addresses stay out of every log, R3).
 */
export async function runBatch(d: RunDeps): Promise<void> {
  let lastEnd = Number.NEGATIVE_INFINITY;
  const rest = (from: number) => {
    for (const it of d.items.slice(from)) d.onEvent({ type: "notSent", key: it.key });
  };
  for (let i = 0; i < d.items.length; i += 1) {
    const { key, email } = d.items[i]!;
    let done = false;
    for (let attempt = 0; !done; attempt += 1) {
      if (d.signal.aborted) return rest(i);
      const gap = BULK_GAP_MS - (d.now() - lastEnd);
      if (gap > 0) await d.sleep(gap, d.signal);
      if (d.signal.aborted) return rest(i);
      d.onEvent({ type: "sending", key });
      let made: { id: string; expiresAt: string };
      try {
        made = await d.invite(email, d.signal);
      } catch (e) {
        lastEnd = d.now();
        if (d.signal.aborted) return rest(i);
        const { code, retryAfterSeconds } = codeOf(e);
        if (code === "rate_limited") {
          if (attempt >= BULK_MAX_RETRIES) {
            d.onEvent({ type: "rateLimited", key });
            done = true;
            continue;
          }
          const seconds = retryAfterSeconds ?? RETRY_AFTER_FALLBACK_S;
          if (seconds > BULK_MAX_WAIT_S) {
            d.onEvent({ type: "rateLimited", key });
            d.onEvent({ type: "stopped", code });
            return rest(i + 1);
          }
          d.onEvent({ type: "waiting", key, seconds });
          await d.sleep(seconds * 1000, d.signal);
          continue;
        }
        if (BATCH_STOP_CODES.includes(code)) {
          d.onEvent({ type: "stopped", code });
          return rest(i);
        }
        d.onEvent({ type: "refused", key, code });
        done = true;
        continue;
      }
      lastEnd = d.now();
      let recorded = false;
      try {
        recorded = (
          await d.record({
            email,
            role: BULK_ROLE,
            identityInvitationId: made.id,
            expiresAt: made.expiresAt,
            batch: d.batch,
          })
        ).ok;
      } catch {
        recorded = false;
      }
      d.onEvent({ type: "sent", key, expiresAt: made.expiresAt, recorded });
      done = true;
    }
  }
}

export type BulkState = {
  rows: BulkRow[];
  phase: "running" | "done";
  /** Seconds the whole batch waits for Identity (429), or null. */
  waiting: number | null;
  /** The batch-wide refusal that stopped the run, if any. */
  stopCode: string | null;
};

export type BulkAction =
  | { type: "start"; rows: readonly PreviewRow[] }
  | { type: "retry" }
  | { type: "event"; event: RowEvent }
  | { type: "finish" };

const patch = (rows: BulkRow[], key: number, p: Partial<BulkRow>): BulkRow[] =>
  rows.map((r) => (r.key === key ? { ...r, ...p } : r));

export function bulkReducer(s: BulkState, a: BulkAction): BulkState {
  switch (a.type) {
    case "start":
      return {
        phase: "running",
        waiting: null,
        stopCode: null,
        rows: a.rows.map((r, key) =>
          r.status === "will"
            ? { key, raw: r.raw, email: r.email, status: "queued" }
            : { key, raw: r.raw, email: r.email, status: "skipped", reason: r.status },
        ),
      };
    case "retry":
      return {
        phase: "running",
        waiting: null,
        stopCode: null,
        rows: s.rows.map((r) =>
          r.status === "rateLimited" || r.status === "notSent"
            ? { key: r.key, raw: r.raw, email: r.email, status: "queued" }
            : r,
        ),
      };
    case "finish":
      return { ...s, phase: "done", waiting: null };
    case "event": {
      const e = a.event;
      switch (e.type) {
        case "sending":
          return { ...s, waiting: null, rows: patch(s.rows, e.key, { status: "sending" }) };
        case "waiting":
          return {
            ...s,
            waiting: e.seconds,
            rows: patch(s.rows, e.key, { status: "waiting" }),
          };
        case "sent":
          return {
            ...s,
            waiting: null,
            rows: patch(s.rows, e.key, {
              status: e.recorded ? "sent" : "sentNotRecorded",
              expiresAt: e.expiresAt,
            }),
          };
        case "refused":
          return {
            ...s,
            waiting: null,
            rows: patch(s.rows, e.key, { status: "refused", code: e.code }),
          };
        case "rateLimited":
          return { ...s, waiting: null, rows: patch(s.rows, e.key, { status: "rateLimited" }) };
        case "notSent":
          return { ...s, rows: patch(s.rows, e.key, { status: "notSent" }) };
        case "stopped":
          return { ...s, waiting: null, stopCode: e.code };
      }
    }
  }
}

export type Progress = { total: number; done: number; sent: number; failed: number };

/** Counts over the rows of this run: skipped rows are not part of it. */
export function progress(rows: readonly BulkRow[]): Progress {
  const p: Progress = { total: 0, done: 0, sent: 0, failed: 0 };
  for (const r of rows) {
    if (r.status === "skipped") continue;
    p.total += 1;
    if (r.status === "sent" || r.status === "sentNotRecorded") {
      p.sent += 1;
      p.done += 1;
    } else if (r.status === "refused" || r.status === "rateLimited" || r.status === "notSent") {
      p.failed += 1;
      p.done += 1;
    }
  }
  return p;
}
