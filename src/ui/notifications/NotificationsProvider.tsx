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
import { createNotificationsApi, type NotificationItem } from "./notifications-api";
import {
  appendPage,
  chunks,
  markAllLocal,
  markReadLocal,
  markUnreadLocal,
  mergeFirstPage,
  pollDelayMs,
  unreadToMark,
} from "./notifications-state";

export type NotificationsStatus = "idle" | "loading" | "ready" | "error";
export type NotificationsError = "markRead" | "markAll" | "loadMore" | null;

type State = {
  unread: number;
  items: NotificationItem[];
  nextCursor: string | null;
  open: boolean;
  status: NotificationsStatus;
  error: NotificationsError;
  /** Rows that were unread when loaded; they keep the "New" chip while the panel stays open. */
  newIds: ReadonlySet<string>;
  now: number;
};

export type NotificationsValue = State & {
  setOpen: (open: boolean) => void;
  markAll: () => void;
  loadMore: () => void;
  retry: () => void;
};

const INITIAL: State = {
  unread: 0,
  items: [],
  nextCursor: null,
  open: false,
  status: "idle",
  error: null,
  newIds: new Set(),
  now: 0,
};

/** Errors after which polling stops: `apiFetch` has already handled the session. */
const ACCESS_CODES: readonly string[] = [
  "unauthenticated",
  "forbidden",
  "member_deactivated",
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
 * the tab becomes visible and every 60 s while it is visible (polling; the SSE signal comes later). Opening the panel
 * marks the shown unread rows read, one request per row. A failed count refresh keeps the last count.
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
  const paged = useRef(false);
  const busy = useRef(false);
  const latest = useRef(state);
  latest.current = state;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** A local count change bumps `seq` first, so a fetch that started earlier never overwrites it. */
  const setUnread = useCallback((fn: (n: number) => number) => {
    seq.current += 1;
    setState((s) => ({ ...s, unread: fn(s.unread) }));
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
    setState((s) => ({ ...s, unread: r.value }));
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
      items: mergeFirstPage(s.items, items),
      nextCursor: paged.current ? s.nextCursor : nextCursor,
      newIds: withNewIds(s.newIds, items),
      status: "ready",
      now: Date.now(),
    }));
  }, [api, signedIn]);

  useEffect(() => {
    void refreshCount();
  }, [refreshCount, pathname]);

  useEffect(() => {
    if (!signedIn) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      clearTimeout(timer);
      const delay = pollDelayMs(document.visibilityState === "visible");
      if (delay === null || stopped.current) return;
      timer = setTimeout(() => {
        void refreshCount();
        if (latest.current.open) void loadFirst();
        arm();
      }, delay);
    };
    const onFocus = () => {
      void refreshCount();
      arm();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") void refreshCount();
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
  }, [signedIn, refreshCount, loadFirst]);

  const { open, items } = state;

  // Mark on open: only the unread rows shown, one request per row, never the same row twice per visit.
  useEffect(() => {
    if (!open) return;
    const ids = unreadToMark(items, attempted.current);
    if (ids.length === 0) return;
    for (const id of ids) attempted.current.add(id);
    const at = new Date().toISOString();
    setState((s) => ({ ...s, items: markReadLocal(s.items, ids, at) }));
    setUnread((n) => Math.max(0, n - ids.length));
    void (async () => {
      const failed: string[] = [];
      for (const group of chunks(ids)) {
        const results = await Promise.all(group.map((id) => api.markRead(id)));
        results.forEach((r, i) => {
          // not_found: the row expired or is gone, so it needs no mark.
          if (!r.ok && r.code !== "not_found") failed.push(group[i]);
        });
      }
      if (!mounted.current) return;
      // Failed ids stay in `attempted` until the panel closes, so a failure cannot loop.
      if (failed.length > 0) {
        setState((s) => ({ ...s, items: markUnreadLocal(s.items, failed), error: "markRead" }));
      }
      void refreshCount();
    })();
  }, [open, items, api, setUnread, refreshCount]);

  const setOpen = useCallback(
    (next: boolean) => {
      attempted.current = new Set();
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
    setUnread(() => 0);
    const r = await api.markAll();
    if (!mounted.current) return;
    if (!r.ok) {
      setState((s) => ({ ...s, items: markUnreadLocal(s.items, wasUnread), error: "markAll" }));
      setUnread(() => before.unread);
    }
    void refreshCount();
  }, [api, setUnread, refreshCount]);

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
