"use client";

import { useEffect, useMemo, useReducer, useState } from "react";
import {
  autoOpen,
  checkedInToday,
  buttonAction,
  checkInOutcome,
  initialSelection,
  moveRoomOutcome,
  popupReducer,
  popupRooms,
  welcomeRooms,
} from "@/lib/checkin-popup";
import type { RoomDto } from "@/lib/rooms/types";
import type { SeatDto } from "@/lib/seats/types";
import { useCookieCelebration } from "../points/CookieCelebrationProvider";
import type { CheckinButtonProps } from "./CheckinButton";
import type { CheckinWelcomeProps } from "./CheckinWelcome";
import type { PresenceApi } from "./presence-api";
import type { useMyPresence } from "./useMyPresence";

type Seats = {
  status: "loading" | "ready" | "error";
  seats: SeatDto[];
  refresh: () => Promise<void>;
};

/**
 * The check-in welcome card and floating button behaviour (PRE-01/02/03, D99): card phase (once per page load),
 * check-in and check-out calls, error and busy state. Returns the props of `CheckinWelcome` and `CheckinButton`.
 */
export function useCheckinFlow(input: {
  mySeats: Seats;
  rooms: readonly RoomDto[];
  /** Open lobbies (PRE-16). */
  lobbies: readonly { roomId: string; roomCode: string; name: string }[];
  myPresence: ReturnType<typeof useMyPresence>;
  presenceApi: PresenceApi;
  shownCode: string | null;
  /** The URL holds a `?room=`/`?seat=` link to keep (`hasViewLink`). */
  linked: boolean;
  navigate: (code: string) => void;
}): {
  popup: CheckinWelcomeProps;
  button: CheckinButtonProps;
  /** The request-a-seat card's "Check in to lobby" (PRE-16): same call and celebration as the welcome card. */
  lobbyCheckIn: {
    busy: boolean;
    errorCode: string | null;
    onCheckIn: (roomId: string, code: string) => void;
  };
} {
  const { mySeats, myPresence, presenceApi, shownCode } = input;
  const { ownCheckedIn } = useCookieCelebration();
  const active = myPresence.data?.presence ?? null;
  const seatCount = mySeats.seats.length;
  const loaded = mySeats.status === "ready" && myPresence.status === "ready";
  const today = checkedInToday(myPresence.data ?? null);
  const wantsAuto = autoOpen({
    seats: mySeats.status,
    seatCount,
    presence: myPresence.status,
    active,
    today,
  });
  // Settled without a reason to open (checked in today already, or no seat): never open later, e.g. after a check-out.
  const wantsSkip = loaded && (today || seatCount === 0);

  const [phase, dispatch] = useReducer(popupReducer, "pending");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);

  useEffect(() => {
    if (wantsAuto) dispatch("auto");
    else if (wantsSkip) dispatch("skip");
  }, [wantsAuto, wantsSkip]);
  const lobbyRows = useMemo(
    () => input.lobbies.map((l) => ({ roomId: l.roomId, code: l.roomCode, name: l.name })),
    [input.lobbies],
  );
  // The card lists seat rooms by name only (D99): no counts, thumbnails or locked rooms.
  const { seatRooms } = useMemo(
    () =>
      popupRooms({
        rooms: input.rooms,
        seats: mySeats.seats,
        recent: myPresence.data?.recent ?? [],
        counts: {},
      }),
    [input.rooms, mySeats.seats, myPresence.data],
  );

  const welcome = useMemo(() => welcomeRooms(seatRooms, lobbyRows), [seatRooms, lobbyRows]);

  async function checkIn(roomId: string): Promise<boolean> {
    setBusy(true);
    setError(null);
    const r = await presenceApi.checkIn(roomId);
    const outcome = checkInOutcome(r);
    if (r.ok) myPresence.apply(r.value);
    if (outcome.refreshPresence) void myPresence.refresh();
    if (outcome.reloadSeats) void mySeats.refresh();
    setError(outcome.errorCode);
    if (outcome.close) dispatch("checkedIn");
    if (r.ok) ownCheckedIn();
    setBusy(false);
    return r.ok;
  }

  const action = buttonAction({
    presence: myPresence.status,
    active,
    seatRooms: seatRooms.map((r) => ({ roomId: r.roomId, code: r.code, name: r.name })),
    lobbies: lobbyRows,
    shownCode,
  });

  async function press() {
    if (action.kind === "checkin") {
      await checkIn(action.roomId);
    } else if (action.kind === "checkout") {
      setBusy(true);
      setError(null);
      const r = await presenceApi.checkOut();
      if (r.ok) myPresence.apply(null);
      else setError(r.code);
      setBusy(false);
    } else if (action.kind === "move") {
      setBusy(true);
      setError(null);
      const r = await presenceApi.moveRoom(action.roomId);
      const outcome = moveRoomOutcome(r);
      if (r.ok) myPresence.apply(r.value);
      if (outcome.refreshPresence) void myPresence.refresh();
      if (outcome.reloadSeats) void mySeats.refresh();
      setError(outcome.errorCode);
      setBusy(false);
    } else if (action.kind === "retry") {
      void myPresence.reload();
    }
  }

  const open = phase === "open";
  return {
    popup: {
      open,
      rooms: welcome,
      selectedCode: picked ?? initialSelection(welcome, shownCode),
      busy,
      errorCode: open ? error : null,
      onSelect: (code) => {
        setPicked(code);
        if (!input.linked) input.navigate(code);
      },
      onCheckIn: (roomId) => void checkIn(roomId),
    },
    button: { action, busy, errorCode: open ? null : error, onPress: () => void press() },
    lobbyCheckIn: {
      busy,
      errorCode: error,
      onCheckIn: (roomId, code) =>
        void checkIn(roomId).then((ok) => {
          if (ok) input.navigate(code);
        }),
    },
  };
}
