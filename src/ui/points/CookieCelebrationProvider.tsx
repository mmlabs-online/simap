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
import { selectCelebration, CELEBRATION_READ_LIMIT } from "@/lib/points/celebration";
import { readCelebrationMarker, writeCelebrationMarker } from "@/lib/points/celebration-marker";
import { workDateUtc7 } from "@/lib/presence/work-date";
import { useAnnouncements } from "../announcements/AnnouncementsProvider";
import { useApiFetch } from "../auth/api-fetch-context";
import { getAuthRuntime } from "../auth/runtime";
import { cookieCelebrationCopy as copy } from "../copy/cookie-celebration";
import { useReducedMotion } from "../roomlayout/useReducedMotion";
import { useSession } from "../session";
import { CookieCelebrationDialog } from "./CookieCelebrationDialog";
import { celebrationCutoffText } from "./celebration-lines";
import { celebrationGate, isEditableTarget } from "./celebration-gate";
import { flowStep, initialFlow, type FlowEvent } from "./celebration-flow";
import { createPointsMemberApi } from "./points-member-api";

type CookieCelebrationContextValue = {
  /** Call after the member's own check-in succeeded and its control has closed (PTS-14, OQ-213). */
  ownCheckedIn: () => void;
  /** Call after the member's own balance dropped (a gift, PTS-16): the shell re-reads it; no celebration check. */
  balanceChanged: () => void;
};

const CookieCelebrationContext = createContext<CookieCelebrationContextValue>({
  ownCheckedIn: () => {},
  balanceChanged: () => {},
});

export function useCookieCelebration(): CookieCelebrationContextValue {
  return useContext(CookieCelebrationContext);
}

const storage = () => localStorage;

/**
 * Drives the cookie celebration pop-up (PTS-14): checks the own history on mount, on a balance rise (after a navigation or a new notification) and after
 * the member's own check-in, and opens the dialog only when nothing else is in the way. Touches no NTF-01 or NTF-02 state.
 */
export function CookieCelebrationProvider({
  balance,
  pathname,
  pointsOn,
  onOwnCheckIn,
  children,
}: {
  balance: number | null;
  pathname: string;
  pointsOn: boolean;
  onOwnCheckIn: () => void;
  children: ReactNode;
}) {
  const session = useSession();
  const apiFetch = useApiFetch();
  const api = useMemo(() => createPointsMemberApi(apiFetch), [apiFetch]);
  const reducedMotion = useReducedMotion();
  const { whatsNewOpen } = useAnnouncements();
  const orgId = session?.orgId ?? null;
  const devToken = Boolean(session?.devToken);

  const [, setVersion] = useState(0);
  const flow = useRef(initialFlow);
  const live = useRef({ pointsOn, whatsNewOpen, orgId, devToken, api });
  live.current = { pointsOn, whatsNewOpen, orgId, devToken, api };
  const alive = useRef(true);
  const checkRef = useRef<() => void>(() => {});
  const tryOpenRef = useRef<() => void>(() => {});

  const dispatch = useCallback((e: FlowEvent) => {
    const r = flowStep(flow.current, e);
    flow.current = r.state;
    setVersion((v) => v + 1);
    if (r.check) checkRef.current();
  }, []);

  const sub = () => getAuthRuntime().store.accountId() ?? (live.current.devToken ? "dev" : null);

  checkRef.current = async () => {
    const { orgId: org, api: a } = live.current;
    const who = sub();
    if (!live.current.pointsOn || who === null || org === null) {
      dispatch({ type: "failed" });
      return;
    }
    const marker = readCelebrationMarker(storage, who, org);
    if (marker.kind === "unavailable") {
      dispatch({ type: "failed" });
      return;
    }
    const [history, settings] = await Promise.all([
      a.myHistory(undefined, CELEBRATION_READ_LIMIT),
      a.settings(),
    ]);
    if (!alive.current) return;
    if (!history.ok) {
      dispatch({ type: "failed" });
      return;
    }
    const result = selectCelebration({
      items: history.value.items,
      marker,
      today: workDateUtc7(new Date()),
    });
    if (result.kind === "move") writeCelebrationMarker(storage, who, org, result.newestId);
    dispatch({
      type: "checked",
      celebrate:
        result.kind === "celebrate"
          ? {
              ...result,
              markerId: marker.kind === "id" ? marker.id : null,
              cutoff: celebrationCutoffText(settings.ok ? settings.value : null),
            }
          : null,
    });
  };

  tryOpenRef.current = () => {
    const s = flow.current;
    const l = live.current;
    if (s.pending === null) return;
    const gate = celebrationGate({
      pointsOn: l.pointsOn,
      visible: document.visibilityState === "visible",
      // The xì dách panel is no modal, but a celebration must not open over the game either.
      modalOpen:
        s.open === null && document.querySelector("dialog[open], [data-xidach-panel]") !== null,
      whatsNewOpen: l.whatsNewOpen,
      editableFocused: isEditableTarget(document.activeElement as HTMLElement | null),
      celebrationOpen: s.open !== null,
    });
    if (gate === "wait") return;
    if (gate === "drop") {
      dispatch({ type: "dropped" });
      return;
    }
    const who = sub();
    if (who === null || l.orgId === null) return;
    // Another tab may have celebrated since this check: then discard it and look again.
    const marker = readCelebrationMarker(storage, who, l.orgId);
    if (marker.kind !== "id" || marker.id !== s.pending.markerId) {
      dispatch({ type: "dropped" });
      if (marker.kind !== "unavailable") dispatch({ type: "mount" }); // asks for a new check
      return;
    }
    if (!writeCelebrationMarker(storage, who, l.orgId, s.pending.newestId)) {
      dispatch({ type: "dropped" });
      return;
    }
    dispatch({ type: "opened" });
  };

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    if (pointsOn) dispatch({ type: "mount" });
    else dispatch({ type: "dropped" });
  }, [pointsOn, dispatch]);

  useEffect(() => {
    dispatch({ type: "balance", value: balance });
  }, [balance, dispatch]);

  // Try to open on every change that could unblock it.
  const pendingId = flow.current.pending?.newestId;
  const openId = flow.current.open?.newestId;
  useEffect(() => {
    tryOpenRef.current();
  }, [pendingId, openId, whatsNewOpen, pathname, pointsOn]);

  useEffect(() => {
    const retry = () => tryOpenRef.current();
    const onFocusOut = () => queueMicrotask(retry);
    document.addEventListener("visibilitychange", retry);
    document.addEventListener("focusout", onFocusOut);
    const observer = new MutationObserver(retry);
    observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open"] });
    return () => {
      document.removeEventListener("visibilitychange", retry);
      document.removeEventListener("focusout", onFocusOut);
      observer.disconnect();
    };
  }, []);

  const ownCheckedIn = useCallback(() => {
    onOwnCheckIn();
    dispatch({ type: "ownCheckIn" });
  }, [onOwnCheckIn, dispatch]);
  const balanceChanged = useCallback(() => onOwnCheckIn(), [onOwnCheckIn]);
  const value = useMemo(() => ({ ownCheckedIn, balanceChanged }), [ownCheckedIn, balanceChanged]);

  const open = flow.current.open;
  return (
    <CookieCelebrationContext.Provider value={value}>
      {children}
      <CookieCelebrationDialog
        open={open !== null}
        title={open ? copy.title(open.total) : ""}
        lines={open?.lines ?? []}
        more={open?.more ?? 0}
        cutoff={open?.cutoff ?? null}
        reducedMotion={reducedMotion}
        onClose={() => dispatch({ type: "closed" })}
      />
    </CookieCelebrationContext.Provider>
  );
}
