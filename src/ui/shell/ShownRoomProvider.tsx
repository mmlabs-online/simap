"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { parseStoredRoom, SHOWN_ROOM_KEY } from "@/lib/shown-room";

type Shown = {
  roomId: string | null;
  /** The check-in view's own count; null until its chat is ready. */
  unread: number | null;
  checkinMounted: boolean;
  /** The check-in view reports the room it shows and its unread count. */
  publish: (roomId: string | null, unread: number | null) => void;
  setCheckinMounted: (mounted: boolean) => void;
  /** Sets (or clears, with null) the shown room without a count. */
  setRoom: (roomId: string | null) => void;
};

function readStored(): string | null {
  try {
    return parseStoredRoom(window.sessionStorage.getItem(SHOWN_ROOM_KEY));
  } catch {
    return null;
  }
}

function writeStored(roomId: string | null) {
  try {
    if (roomId === null) window.sessionStorage.removeItem(SHOWN_ROOM_KEY);
    else window.sessionStorage.setItem(SHOWN_ROOM_KEY, roomId);
  } catch {
    // storage unavailable: the id stays in memory only
  }
}

const noop = () => {};
const DEFAULT: Shown = {
  roomId: null,
  unread: null,
  checkinMounted: false,
  publish: noop,
  setCheckinMounted: noop,
  setRoom: noop,
};

const Ctx = createContext<Shown | null>(null);

/** The room shown on the check-in view in this browser tab, shared with the shell (PRE-08). */
export function ShownRoomProvider({ children }: { children: ReactNode }) {
  const [roomId, setRoomId] = useState<string | null>(null);
  const [unread, setUnread] = useState<number | null>(null);
  const [checkinMounted, setMounted] = useState(false);

  useEffect(() => {
    setRoomId((cur) => cur ?? readStored());
  }, []);

  const publish = useCallback((id: string | null, n: number | null) => {
    setUnread(n);
    if (id !== null) {
      setRoomId(id);
      writeStored(id);
    }
  }, []);
  const setRoom = useCallback((id: string | null) => {
    setRoomId(id);
    setUnread(null);
    writeStored(id);
  }, []);

  const value = useMemo(
    () => ({ roomId, unread, checkinMounted, publish, setCheckinMounted: setMounted, setRoom }),
    [roomId, unread, checkinMounted, publish, setRoom],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** A no-op outside the provider. */
export function useShownRoom(): Shown {
  return useContext(Ctx) ?? DEFAULT;
}
