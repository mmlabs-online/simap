import type { MemberAnnouncement } from "@/lib/announcements/types";
import { recheckDue } from "@/lib/season";
import type { AnnouncementChannel, AnnouncementMessage } from "./announcement-channel";

type Doc = {
  visibilityState: string;
  addEventListener(type: "visibilitychange", fn: () => void): void;
  removeEventListener(type: "visibilitychange", fn: () => void): void;
};

export type AnnouncementSyncDeps = {
  /** `null` = unknown account (not dev mode): this tab does not broadcast and ignores messages. */
  accountId: string | null;
  orgId: string;
  doc: Doc;
  channel: AnnouncementChannel | null;
  /** `undefined` = no usable answer (error, absent key, bad body): keep the current state. */
  fetchAnnouncement: (signal: AbortSignal) => Promise<MemberAnnouncement | null | undefined>;
  onRead: (read: MemberAnnouncement | null) => void;
  onClosed: (id: string) => void;
  now: () => number;
};

/**
 * Keeps this tab's announcement current for one org and account (NTF-02, OQ-105): re-reads when the tab becomes visible
 * again (at most every 5 minutes), follows `closed` and `changed` messages from other tabs at once. No retry, no polling.
 */
export function createAnnouncementSync(deps: AnnouncementSyncDeps) {
  const { accountId, orgId, doc, channel } = deps;
  let lastReadAt = deps.now();
  let inflight: AbortController | null = null;
  let dead = false;
  let unsubscribe: (() => void) | null = null;

  const abort = () => {
    inflight?.abort();
    inflight = null;
  };

  const read = () => {
    const ctl = new AbortController();
    inflight = ctl;
    deps.fetchAnnouncement(ctl.signal).then(
      (result) => {
        if (dead || inflight !== ctl) return;
        inflight = null;
        lastReadAt = deps.now();
        if (result !== undefined) deps.onRead(result);
      },
      () => {
        if (dead || inflight !== ctl) return;
        inflight = null;
        lastReadAt = deps.now(); // no retry before the next interval
      },
    );
  };

  const refresh = () => {
    if (dead) return;
    abort();
    read();
  };

  const onVisible = () => {
    if (doc.visibilityState !== "visible" || inflight || !recheckDue(lastReadAt, deps.now()))
      return;
    read();
  };

  const post = (m: AnnouncementMessage) => channel?.post(m);

  return {
    start() {
      doc.addEventListener("visibilitychange", onVisible);
      unsubscribe =
        channel?.subscribe((m) => {
          if (m.accountId !== accountId || m.orgId !== orgId) return;
          if (m.type === "closed") deps.onClosed(m.id);
          else refresh();
        }) ?? null;
    },
    stop() {
      dead = true;
      abort();
      doc.removeEventListener("visibilitychange", onVisible);
      unsubscribe?.();
      unsubscribe = null;
    },
    /** Re-reads now, ignoring the 5-minute throttle. */
    refresh,
    /** The gate just read `/api/me`: restart the 5-minute interval. */
    markRead() {
      lastReadAt = deps.now();
    },
    announceClosed(id: string) {
      if (accountId) post({ v: 1, type: "closed", accountId, orgId, id, at: deps.now() });
    },
    announceChanged() {
      if (accountId) post({ v: 1, type: "changed", accountId, orgId, at: deps.now() });
    },
  };
}

export type AnnouncementSync = ReturnType<typeof createAnnouncementSync>;
