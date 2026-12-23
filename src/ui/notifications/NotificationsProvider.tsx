"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { useApiFetch } from "../auth/api-fetch-context";
import { useSession } from "../session";
import { notificationsCopy as copy } from "../copy/notifications";
import { createNotificationsApi, type NotificationItem } from "./notifications-api";
import {
  appendPage,
  chunks,
  countThenFirst,
  countUpdate,
  createRefreshGate,
  countKind,
  markAllLocal,
  markReadLocal,
  markUnreadLocal,
  mergeFirstPage,
  pollDelayMs,
  unreadToMark,
} from "./notifications-state";
import { useMemberEvents } from "./useMemberEvents";

export type NotificationsStatus = "idle" | "loading" | "ready" | "error";
export type NotificationsError = "markRead" | "markAll" | "loadMore" | null;

type State = {
  unread: number;
  /** Of `unread`, the chat_mention rows: the tab counts those through the chat read state (D132). */
  unreadChatMention: number;
  items: NotificationItem[];
  nextCursor: string | null;
  open: boolean;
  status: NotificationsStatus;
  error: NotificationsError;
  /** Rows that were unread when loaded; they keep the "New" chip while the panel stays open. */
  newIds: ReadonlySet<string>;
  now: number;
  /** Polite screen-reader text for new arrivals (cleared after a few seconds). */
  announcement: string | null;
  /** Refreshes that saw the unread count rise; drives the header balance re-read (PTS-14, D189). */
  arrivals: number;
};

export type NotificationsValue = State & {
  setOpen: (open: boolean) => void;
  markAll: () => void;
  loadMore: () => void;
  retry: () => void;
};

const INITIAL: State = {
  unread: 0,
  unreadChatMention: 0,
  items: [],
  nextCursor: null,
  open: false,
  status: "idle",
  error: null,
  newIds: new Set(),
  now: 0,
  announcement: null,
  arrivals: 0,
};

/** How long an announcement stays; arrivals inside this window are summed. */
const ANNOUNCE_MS = 5000;

/** Errors after which polling stops: `apiFetch` has already handled the session. */
const ACCESS_CODES: readonly string[] = [
  "unauthenticated",
  "forbidden",
  "member_deactivated",
  "org_maintenance",
  "org_required",
];

const NotificationsContext = createContext<NotificationsValue | null>(null);

/** The bell's state, or null outside the provider. */
export function useNotifications(): NotificationsValue | null {
  return useContext(NotificationsContext);
}

function withNewIds(prev: ReadonlySet<string>, rows: readonly NotificationItem[]) {
  const fresh = rows.filter((n) => n.readAt === null && !prev.has(n.id));
  return fresh.length === 0 ? prev : new Set([...prev, ...fresh.map((n) => n.id)]);
}

/**
 * Holds the unread count and the list for the bell. The count refreshes on mount, on a route change, on focus, when
 * the tab becomes visible, on every signal and `ready` of the member stream (D93), and by polling while the tab is
 * visible (every 180 s while the stream is live, every 60 s while it is down). Opening the panel
 * marks the shown unread rows read, one request per row. A failed count refresh keeps the last count.
 * A refresh that sees the count rise bumps `arrivals`, which makes the shell re-read the header balance (BUG-026).
 */
export function NotificationsProvider({ children }: { children: ReactNode }) {
  const apiFetch = useApiFetch();
  const api = useMemo(() => createNotificationsApi(apiFetch), [apiFetch]);
  const signedIn = useSession() !== null;
  const pathname = usePathname() ?? "/";
  const [state, setState] = useState<State>(INITIAL);
  const mounted = useRef(true);
  const stopped = useRef(false);
  const seq = useRef(0);
  const attempted = useRef<Set<string>>(new Set());
  const localReads = useRef<Set<string>>(new Set());
  const gate = useRef(createRefreshGate());
  const baseline = useRef(false);
  const burst = useRef(0);
  const announceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const paged = useRef(false);
  const busy = useRef(false);
  const latest = useRef(state);
  latest.current = state;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(announceTimer.current);
    };
  }, []);

  useEffect(() => {
    baseline.current = false;
  }, [signedIn]);

  /** A local count change bumps `seq` first, so a fetch that started earlier never overwrites it. */
  const setUnread = useCallback((fn: (n: number) => number, mentionFn?: (n: number) => number) => {
    seq.current += 1;
    setState((s) => ({
      ...s,
      unread: fn(s.unread),
      unreadChatMention: mentionFn ? mentionFn(s.unreadChatMention) : s.unreadChatMention,
    }));
  }, []);

  const refreshCount = useCallback(async () => {
    if (!signedIn || stopped.current) return;
    const mine = ++seq.current;
    const r = await api.unreadCount();
    if (!mounted.current) return;
    if (!r.ok) {
      if (ACCESS_CODES.includes(r.code)) stopped.current = true;
      return;
    }
    if (seq.current !== mine) return;
    const { delta: d, arrivals } = countUpdate(
      baseline.current ? latest.current.unread : null,
      r.value.unread,
      latest.current.arrivals,
    );
    baseline.current = true;
    if (d === 0) {
      setState((s) => ({ ...s, unread: r.value.unread, unreadChatMention: r.value.chatMention }));
      return;
    }
    burst.current += d;
    const text = copy.announce(burst.current);
    setState((s) => ({
      ...s,
      unread: r.value.unread,
      unreadChatMention: r.value.chatMention,
      announcement: text,
      arrivals,
    }));
    clearTimeout(announceTimer.current);
    announceTimer.current = setTimeout(() => {
      burst.current = 0;
      setState((s) => ({ ...s, announcement: null }));
    }, ANNOUNCE_MS);
  }, [api, signedIn]);

  const loadFirst = useCallback(async () => {
    if (!signedIn) return;
    const r = await api.list();
    if (!mounted.current) return;
    if (!r.ok) {
      setState((s) => (s.status === "ready" ? s : { ...s, status: "error" }));
      return;
    }
    const { items, nextCursor } = r.value;
    setState((s) => ({
      ...s,
      items: mergeFirstPage(s.items, items, localReads.current),
      nextCursor: paged.current ? s.nextCursor : nextCursor,
      newIds: withNewIds(s.newIds, items),
      status: "ready",
      now: Date.now(),
    }));
  }, [api, signedIn]);

  /** Every external trigger (route, poll, focus, visibility, stream) goes through the gate. */
  const refresh = useCallback(() => {
    if (!gate.current.request()) return;
    void countThenFirst(refreshCount, loadFirst, () => latest.current.open);
  }, [refreshCount, loadFirst]);

  const { live } = useMemberEvents(apiFetch, signedIn, { onSignal: refresh, onReady: refresh });

  // The route/mount trigger goes through the gate too; a deferred request is covered by the batch's closing refresh.
  useEffect(() => {
    if (gate.current.request()) void refreshCount();
  }, [refreshCount, pathname]);

  useEffect(() => {
    if (!signedIn) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      clearTimeout(timer);
      const delay = pollDelayMs({ visible: document.visibilityState === "visible", live });
      if (delay === null || stopped.current) return;
      timer = setTimeout(() => {
        refresh();
        arm();
      }, delay);
    };
    const onFocus = () => {
      refresh();
      arm();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") refresh();
      arm();
    };
    arm();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [signedIn, refresh, live]);

  const { open, items } = state;

  // Mark on open: only the unread rows shown, one request per row, never the same row twice per visit.
  useEffect(() => {
    if (!open) return;
    const ids = unreadToMark(items, attempted.current);
    if (ids.length === 0) return;
    for (const id of ids) {
      attempted.current.add(id);
      localReads.current.add(id);
    }
    const at = new Date().toISOString();
    setState((s) => ({ ...s, items: markReadLocal(s.items, ids, at) }));
    const marked = countKind(items, ids, "chat_mention");
    setUnread(
      (n) => Math.max(0, n - ids.length),
      (m) => Math.max(0, m - marked),
    );
    gate.current.begin();
    void (async () => {
      const failed: string[] = [];
      for (const group of chunks(ids)) {
        const results = await Promise.all(group.map((id) => api.markRead(id)));
        results.forEach((r, i) => {
          // not_found: the row expired or is gone, so it needs no mark.
          if (!r.ok && r.code !== "not_found") failed.push(group[i]);
        });
      }
      const flush = gate.current.end();
      if (!mounted.current) return;
      for (const id of failed) localReads.current.delete(id);
      // Failed ids stay in `attempted` until the panel closes, so a failure cannot loop.
      if (failed.length > 0) {
        setState((s) => ({ ...s, items: markUnreadLocal(s.items, failed), error: "markRead" }));
        const back = countKind(items, failed, "chat_mention");
        setUnread(
          (n) => n + failed.length,
          (m) => m + back,
        );
      }
      if (flush) void countThenFirst(refreshCount, loadFirst, () => latest.current.open);
      else void refreshCount();
    })();
  }, [open, items, api, setUnread, refreshCount, loadFirst]);

  const setOpen = useCallback(
    (next: boolean) => {
      attempted.current = new Set();
      localReads.current = new Set();
      if (next) {
        setState((s) => ({
          ...s,
          open: true,
          error: null,
          status: s.status === "ready" ? "ready" : "loading",
          now: Date.now(),
        }));
        void loadFirst();
      } else {
        setState((s) => ({ ...s, open: false, error: null, newIds: new Set() }));
      }
    },
    [loadFirst],
  );

  const retry = useCallback(() => {
    setState((s) => ({ ...s, status: "loading", error: null }));
    void loadFirst();
  }, [loadFirst]);

  const markAll = useCallback(async () => {
    const before = latest.current;
    const wasUnread = before.items.filter((n) => n.readAt === null).map((n) => n.id);
    const at = new Date().toISOString();
    setState((s) => ({ ...s, items: markAllLocal(s.items, at), error: null }));
    setUnread(
      () => 0,
      () => 0,
    );
    for (const id of wasUnread) localReads.current.add(id);
    gate.current.begin();
    const r = await api.markAll();
    const flush = gate.current.end();
    if (!mounted.current) return;
    if (!r.ok) {
      for (const id of wasUnread) localReads.current.delete(id);
      setState((s) => ({ ...s, items: markUnreadLocal(s.items, wasUnread), error: "markAll" }));
      setUnread(
        () => before.unread,
        () => before.unreadChatMention,
      );
    }
    if (flush) void countThenFirst(refreshCount, loadFirst, () => latest.current.open);
    else void refreshCount();
  }, [api, setUnread, refreshCount, loadFirst]);

  const loadMore = useCallback(async () => {
    const cursor = latest.current.nextCursor;
    if (cursor === null || busy.current) return;
    busy.current = true;
    setState((s) => ({ ...s, error: null }));
    const r = await api.list(cursor);
    busy.current = false;
    if (!mounted.current) return;
    if (!r.ok) {
      setState((s) => ({ ...s, error: "loadMore" }));
      return;
    }
    paged.current = true;
    const { items: rows, nextCursor } = r.value;
    setState((s) => ({
      ...s,
      items: appendPage(s.items, rows),
      nextCursor,
      newIds: withNewIds(s.newIds, rows),
      now: Date.now(),
    }));
  }, [api]);

  const value = useMemo<NotificationsValue>(
    () => ({
      ...state,
      setOpen,
      markAll: () => void markAll(),
      loadMore: () => void loadMore(),
      retry,
    }),
    [state, setOpen, markAll, loadMore, retry],
  );

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}
