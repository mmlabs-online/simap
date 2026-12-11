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
import {
  announcementPopupId,
  applyAnnouncementClose,
  applyAnnouncementRead,
  initialAnnouncementState,
  isAnnouncementPopupOpen,
  isBannerVisible,
  readAnnouncementField,
} from "@/lib/announcements/member-state";
import type { MemberAnnouncement } from "@/lib/announcements/types";
import { useApiFetch } from "../auth/api-fetch-context";
import { getAuthRuntime } from "../auth/runtime";
import { useSession } from "../session";
import { createAnnouncementChannel } from "./announcement-channel";
import { createAnnouncementSync, type AnnouncementSync } from "./announcement-sync";
import { WhatsNewDialog } from "./WhatsNewDialog";

type AnnouncementsContextValue = {
  current: MemberAnnouncement | null;
  /** A current announcement this account has not closed. */
  visible: boolean;
  /** The What's new dialog is open (auto popup or help entry): the cookie celebration waits for it (PTS-14). */
  whatsNewOpen: boolean;
  close: () => void;
  /** Opens the current announcement in the dialog; changes no close state. */
  openWhatsNew: () => void;
  /** Call after a successful publish or withdraw: re-reads here and asks the other tabs to re-read. */
  announceChanged: () => void;
};

const AnnouncementsContext = createContext<AnnouncementsContextValue>({
  current: null,
  visible: false,
  whatsNewOpen: false,
  close: () => {},
  openWhatsNew: () => {},
  announceChanged: () => {},
});

export function useAnnouncements(): AnnouncementsContextValue {
  return useContext(AnnouncementsContext);
}

/** What closing the dialog does: the auto popup stores the close; the help-entry dialog stores nothing. */
export const whatsNewCloseAction = ({
  popupOpen,
}: {
  popupOpen: boolean;
}): { storeClose: boolean; focus: "restore" | "help" } =>
  popupOpen ? { storeClose: true, focus: "restore" } : { storeClose: false, focus: "help" };

/** Owns the member's announcement state, its tab sync, the close call and the "What's new" dialog (NTF-02). */
export function AnnouncementsProvider({ children }: { children: ReactNode }) {
  const session = useSession();
  const apiFetch = useApiFetch();
  const orgId = session?.orgId;
  const seed = session?.announcement;
  const accountId = getAuthRuntime().store.accountId() ?? (session?.devToken ? "dev" : null);
  const [state, setState] = useState(() => initialAnnouncementState(seed));
  // The auto popup opens on mount only (page load, sign-in, org switch), never over work in an open tab.
  const [popupId] = useState(() => announcementPopupId(initialAnnouncementState(seed)));
  const [dialogOpen, setDialogOpen] = useState(false);
  const syncRef = useRef<AnnouncementSync | null>(null);
  const first = useRef(true);

  // A permission refresh that keeps the generation re-reads `/api/me`: apply what it carries.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setState((s) => applyAnnouncementRead(s, seed));
    if (seed !== undefined) syncRef.current?.markRead();
  }, [seed]);

  useEffect(() => {
    if (!orgId) return;
    const channel = createAnnouncementChannel();
    const sync = createAnnouncementSync({
      accountId,
      orgId,
      doc: document,
      channel,
      fetchAnnouncement: async (signal) => {
        const res = await apiFetch("/api/me", { signal });
        if (!res.ok) return undefined;
        const body: unknown = await res.json();
        return typeof body === "object" && body !== null
          ? readAnnouncementField(body as Record<string, unknown>)
          : undefined;
      },
      onRead: (read) => setState((s) => applyAnnouncementRead(s, read)),
      onClosed: (id) => setState((s) => applyAnnouncementClose(s, id)),
      now: () => Date.now(),
    });
    syncRef.current = sync;
    sync.start();
    return () => {
      sync.stop();
      channel.close();
      syncRef.current = null;
    };
  }, [orgId, accountId, apiFetch]);

  const visible = isBannerVisible(state);
  const current = state.current;
  const popupOpen = isAnnouncementPopupOpen(state, popupId);

  const close = useCallback(() => {
    if (!visible || !current) return;
    const id = current.id;
    setState((s) => applyAnnouncementClose(s, id));
    syncRef.current?.announceClosed(id);
    // Optimistic: no revert and no retry; a failed write shows the popup again on the next load. The POST is idempotent.
    void apiFetch(`/api/announcements/${id}/close`, { method: "POST" }).catch(() => {});
  }, [visible, current, apiFetch]);

  const openWhatsNew = useCallback(() => setDialogOpen(true), []);
  const announceChanged = useCallback(() => {
    syncRef.current?.announceChanged();
    syncRef.current?.refresh();
  }, []);

  const value = useMemo(
    () => ({
      current,
      visible,
      whatsNewOpen: dialogOpen || popupOpen,
      close,
      openWhatsNew,
      announceChanged,
    }),
    [current, visible, dialogOpen, popupOpen, close, openWhatsNew, announceChanged],
  );

  return (
    <AnnouncementsContext.Provider value={value}>
      {children}
      <WhatsNewDialog
        open={dialogOpen || popupOpen}
        announcement={current}
        closeOnBackdrop={!popupOpen}
        showReadAgain={popupOpen}
        onClose={() => {
          const action = whatsNewCloseAction({ popupOpen });
          if (action.storeClose) close();
          setDialogOpen(false);
          // The help pill has unmounted, so return focus to the help button itself; the popup path relies on the
          // native dialog restoring focus to the previously focused element.
          if (action.focus === "help")
            queueMicrotask(() =>
              (
                document.querySelector('[data-slot="help-fab"] > button') as HTMLElement | null
              )?.focus(),
            );
        }}
      />
    </AnnouncementsContext.Provider>
  );
}
