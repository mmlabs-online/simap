import type { PlanImageMeta } from "@/lib/sprites/layout";

type SaveResult = { ok: true; meta: PlanImageMeta } | { ok: false; code: string };

type Options = {
  save: (roomId: string, opacity: number) => Promise<SaveResult>;
  delayMs?: number;
  /** A save succeeded and no newer change is waiting. */
  onSaved: (meta: PlanImageMeta) => void;
  /** A save failed: the caller reverts to `lastSaved` (null when nothing was saved yet). */
  onFailed: (code: string, lastSaved: number | null) => void;
};

/** A debounced opacity PATCH: one save `delayMs` after the last change, last write wins, a reply for an older value is ignored. */
export function createOpacitySaver({ save, delayMs = 400, onSaved, onFailed }: Options) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: { roomId: string; opacity: number } | null = null;
  let latest = 0;
  let lastSaved: number | null = null;
  let disposed = false;

  async function run(job: { roomId: string; opacity: number }) {
    const mine = ++latest;
    const r = await save(job.roomId, job.opacity);
    if (disposed || mine !== latest || pending) return;
    if (r.ok) {
      lastSaved = r.meta.opacity;
      onSaved(r.meta);
    } else {
      onFailed(r.code, lastSaved);
    }
  }

  function flush() {
    if (timer) clearTimeout(timer);
    timer = null;
    const job = pending;
    pending = null;
    if (job) void run(job);
  }

  return {
    /** The opacity the server last confirmed; the caller seeds it with the room's value. */
    seed(opacity: number | null) {
      lastSaved = opacity;
    },
    change(roomId: string, opacity: number) {
      pending = { roomId, opacity };
      if (timer) clearTimeout(timer);
      timer = setTimeout(flush, delayMs);
    },
    flush,
    dispose() {
      flush();
      disposed = true;
    },
  };
}

export type OpacitySaver = ReturnType<typeof createOpacitySaver>;
