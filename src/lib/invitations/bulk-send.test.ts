import { describe, expect, it, vi } from "vitest";
import {
  BATCH_STOP_CODES,
  BULK_GAP_MS,
  BULK_MAX_WAIT_S,
  bulkReducer,
  progress,
  runBatch,
  type BulkState,
  type RecordValue,
  type RowEvent,
  type RunDeps,
} from "./bulk-send";
import type { PreviewRow } from "./bulk-preview";

const BATCH = "44444444-4444-4444-8444-444444444444";
const items = (n: number) => Array.from({ length: n }, (_, i) => ({ key: i, email: `u${i}@x.vn` }));

function harness(over: Partial<RunDeps> & { invite?: RunDeps["invite"] } = {}) {
  let t = 1_000_000;
  const log: string[] = [];
  const events: RowEvent[] = [];
  const records: RecordValue[] = [];
  const ctl = new AbortController();
  const deps: RunDeps = {
    items: items(2),
    batch: BATCH,
    invite: async (email) => {
      log.push(`invite@${t}:${email}`);
      t += 100;
      return { id: `id-${email}`, expiresAt: "2026-12-30T00:00:00.000Z" };
    },
    record: async (v) => {
      records.push(v);
      return { ok: true };
    },
    now: () => t,
    sleep: async (ms) => {
      log.push(`sleep:${ms}`);
      t += ms;
    },
    signal: ctl.signal,
    onEvent: (e) => events.push(e),
    ...over,
  };
  return { deps, log, events, records, ctl, time: () => t };
}
const statusOf = (events: RowEvent[], key: number) =>
  events.filter((e) => "key" in e && e.key === key).map((e) => e.type);

describe("runBatch", () => {
  it("sends one at a time, at least 500 ms after the previous call ended, and records each 201 once", async () => {
    const h = harness();
    await runBatch(h.deps);
    expect(h.log).toEqual([
      "invite@1000000:u0@x.vn",
      `sleep:${BULK_GAP_MS - 0}`,
      "invite@1000600:u1@x.vn",
    ]);
    expect(h.records).toHaveLength(2);
    expect(h.records[0]).toEqual({
      email: "u0@x.vn",
      role: "simap:user",
      identityInvitationId: "id-u0@x.vn",
      expiresAt: "2026-12-30T00:00:00.000Z",
      batch: BATCH,
    });
    expect(h.records.every((r) => r.batch === BATCH && r.role === "simap:user")).toBe(true);
    expect(statusOf(h.events, 1)).toEqual(["sending", "sent"]);
  });

  it("a 429 waits Retry-After, retries the same row, then succeeds", async () => {
    let n = 0;
    const h = harness({
      items: items(1),
      invite: async () => {
        n += 1;
        if (n === 1) throw { code: "rate_limited", retryAfterSeconds: 7 };
        return { id: "i", expiresAt: "2026-12-30T00:00:00.000Z" };
      },
    });
    await runBatch(h.deps);
    expect(h.log).toContain("sleep:7000");
    expect(h.events.filter((e) => e.type === "waiting")).toEqual([
      { type: "waiting", key: 0, seconds: 7 },
    ]);
    expect(statusOf(h.events, 0).at(-1)).toBe("sent");
    expect(n).toBe(2);
  });

  it("a missing Retry-After waits 30 s; the 4th 429 marks the row rate limited and continues", async () => {
    const calls: string[] = [];
    const h = harness({
      invite: async (email) => {
        calls.push(email);
        if (email === "u0@x.vn") throw { code: "rate_limited" };
        return { id: "i", expiresAt: "2026-12-30T00:00:00.000Z" };
      },
    });
    await runBatch(h.deps);
    expect(calls.filter((c) => c === "u0@x.vn")).toHaveLength(4);
    expect(h.log.filter((l) => l === "sleep:30000")).toHaveLength(3);
    expect(statusOf(h.events, 0).at(-1)).toBe("rateLimited");
    expect(statusOf(h.events, 1).at(-1)).toBe("sent");
  });

  it("a Retry-After above the cap does not sleep longer than BULK_MAX_WAIT_S", async () => {
    let n = 0;
    const h = harness({
      items: items(3),
      invite: async () => {
        n += 1;
        throw { code: "rate_limited", retryAfterSeconds: 86400 };
      },
    });
    await runBatch(h.deps);
    const sleeps = h.log.filter((l) => l.startsWith("sleep:")).map((l) => Number(l.slice(6)));
    expect(sleeps.every((ms) => ms <= BULK_MAX_WAIT_S * 1000)).toBe(true);
    expect(h.events.some((e) => e.type === "waiting")).toBe(false);
    expect(h.events).toContainEqual({ type: "stopped", code: "rate_limited" });
    expect([0, 1, 2].map((k) => statusOf(h.events, k).at(-1))).toEqual([
      "rateLimited",
      "notSent",
      "notSent",
    ]);
    expect(n).toBe(1);
  });

  it("a Retry-After of exactly BULK_MAX_WAIT_S still waits", async () => {
    let n = 0;
    const h = harness({
      items: items(1),
      invite: async () => {
        n += 1;
        if (n === 1) throw { code: "rate_limited", retryAfterSeconds: BULK_MAX_WAIT_S };
        return { id: "i", expiresAt: "2026-12-30T00:00:00.000Z" };
      },
    });
    await runBatch(h.deps);
    expect(h.log).toContain("sleep:300000");
    expect(h.events).toContainEqual({ type: "waiting", key: 0, seconds: BULK_MAX_WAIT_S });
    expect(statusOf(h.events, 0).at(-1)).toBe("sent");
  });

  it("an over-cap Retry-After on a retry attempt also stops without waiting", async () => {
    let n = 0;
    const h = harness({
      items: items(2),
      invite: async () => {
        n += 1;
        throw { code: "rate_limited", retryAfterSeconds: n === 1 ? 5 : 5000 };
      },
    });
    await runBatch(h.deps);
    expect(h.log).toContain("sleep:5000");
    expect(h.log).not.toContain("sleep:5000000");
    expect(h.events.filter((e) => e.type === "waiting")).toHaveLength(1);
    expect(h.events).toContainEqual({ type: "stopped", code: "rate_limited" });
    expect([0, 1].map((k) => statusOf(h.events, k).at(-1))).toEqual(["rateLimited", "notSent"]);
    expect(n).toBe(2);
  });

  it.each(BATCH_STOP_CODES)("%s stops the batch and marks the rest not sent", async (code) => {
    const h = harness({
      items: items(3),
      invite: async () => {
        throw { code };
      },
    });
    await runBatch(h.deps);
    expect(h.events).toContainEqual({ type: "stopped", code });
    expect([0, 1, 2].map((k) => statusOf(h.events, k).at(-1))).toEqual([
      "notSent",
      "notSent",
      "notSent",
    ]);
    expect(h.records).toHaveLength(0);
  });

  it("validation_error and unknown refuse only that row and continue", async () => {
    const codes = ["validation_error", "unknown"];
    let n = 0;
    const h = harness({
      items: items(3),
      invite: async () => {
        const c = codes[n++];
        if (c) throw { code: c };
        return { id: "i", expiresAt: "2026-12-30T00:00:00.000Z" };
      },
    });
    await runBatch(h.deps);
    expect(h.events.filter((e) => e.type === "refused")).toEqual([
      { type: "refused", key: 0, code: "validation_error" },
      { type: "refused", key: 1, code: "unknown" },
    ]);
    expect(statusOf(h.events, 2).at(-1)).toBe("sent");
  });

  it("a failed record is sent-not-recorded and never re-invites", async () => {
    const invite = vi.fn(async () => ({ id: "i", expiresAt: "2026-12-30T00:00:00.000Z" }));
    const h = harness({ items: items(1), invite, record: async () => ({ ok: false }) });
    await runBatch(h.deps);
    expect(invite).toHaveBeenCalledTimes(1);
    expect(h.events.at(-1)).toMatchObject({ type: "sent", recorded: false });
  });

  it("an abort during a sleep marks the rest not sent", async () => {
    const h = harness({ items: items(3) });
    h.deps.sleep = async (_ms, signal) => {
      h.ctl.abort();
      expect(signal.aborted).toBe(true);
    };
    await runBatch(h.deps);
    expect(statusOf(h.events, 0).at(-1)).toBe("sent");
    expect([1, 2].map((k) => statusOf(h.events, k).at(-1))).toEqual(["notSent", "notSent"]);
  });

  it("an abort during an invite call marks that row and the rest not sent", async () => {
    const h = harness({ items: items(2) });
    h.deps.invite = async () => {
      h.ctl.abort();
      throw { code: "network" };
    };
    await runBatch(h.deps);
    expect(h.events.some((e) => e.type === "stopped")).toBe(false);
    expect([0, 1].map((k) => statusOf(h.events, k).at(-1))).toEqual(["notSent", "notSent"]);
  });

  it("a retry run over failed rows keeps the batch id", async () => {
    const h = harness({ items: [{ key: 5, email: "r@x.vn" }] });
    await runBatch(h.deps);
    expect(h.records[0]!.batch).toBe(BATCH);
  });

  it("never writes to the console", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    const h = harness({
      invite: async () => {
        throw { code: "unknown" };
      },
    });
    await runBatch(h.deps);
    for (const s of spies) expect(s).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});

const preview: PreviewRow[] = [
  { raw: "a", email: "a@x.vn", status: "will" },
  { raw: "b", email: "b@x.vn", status: "will" },
  { raw: "m", email: "m@x.vn", status: "member" },
  { raw: "bad", email: null, status: "invalid" },
];
const ev = (s: BulkState, event: RowEvent) => bulkReducer(s, { type: "event", event });

describe("bulkReducer", () => {
  it("start queues will rows and skips the others with their reason", () => {
    const s = bulkReducer({} as BulkState, { type: "start", rows: preview });
    expect(s.rows.map((r) => r.status)).toEqual(["queued", "queued", "skipped", "skipped"]);
    expect(s.rows[2]!.reason).toBe("member");
    expect(progress(s.rows)).toEqual({ total: 2, done: 0, sent: 0, failed: 0 });
  });

  it("folds row events, the waiting notice and the stop code", () => {
    let s = bulkReducer({} as BulkState, { type: "start", rows: preview });
    s = ev(s, { type: "sending", key: 0 });
    s = ev(s, { type: "sent", key: 0, expiresAt: "e", recorded: true });
    s = ev(s, { type: "waiting", key: 1, seconds: 9 });
    expect(s.waiting).toBe(9);
    s = ev(s, { type: "stopped", code: "session_invalid" });
    s = ev(s, { type: "notSent", key: 1 });
    s = bulkReducer(s, { type: "finish" });
    expect(s).toMatchObject({ phase: "done", waiting: null, stopCode: "session_invalid" });
    expect(s.rows[0]).toMatchObject({ status: "sent", expiresAt: "e" });
    expect(progress(s.rows)).toEqual({ total: 2, done: 2, sent: 1, failed: 1 });
  });

  it("retry requeues only rate limited and not sent rows", () => {
    let s = bulkReducer({} as BulkState, { type: "start", rows: preview });
    s = ev(s, { type: "sent", key: 0, expiresAt: "e", recorded: false });
    s = ev(s, { type: "rateLimited", key: 1 });
    s = bulkReducer(s, { type: "retry" });
    expect(s.rows.map((r) => r.status)).toEqual([
      "sentNotRecorded",
      "queued",
      "skipped",
      "skipped",
    ]);
    expect(s.phase).toBe("running");
  });
});
