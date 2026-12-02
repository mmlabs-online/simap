"use client";

import { useEffect, useMemo } from "react";
import { pickShownRoomId, resolveFirstRoomId } from "@/lib/shown-room";
import { offeredRooms } from "@/lib/rooms/visibility";
import { useApiFetch } from "../auth/api-fetch-context";
import { createPresenceApi } from "../checkin/presence-api";
import { useMyPresence } from "../checkin/useMyPresence";
import { useMySeats } from "../portal/useMySeats";
import { createRoomsApi } from "../rooms/rooms-api";
import { useRooms } from "../rooms/useRooms";
import { createSeatsApi } from "../seats/seats-api";
import { useShownRoom } from "./ShownRoomProvider";

/**
 * Renders nothing. Mounted only while no shown room is known: works out the PRE-01 first room and reports its id
 * (same inputs as the check-in view). A member without a seat gives no room.
 */
export function FirstRoomResolver() {
  const apiFetch = useApiFetch();
  const seatsApi = useMemo(() => createSeatsApi(apiFetch), [apiFetch]);
  const roomsApi = useMemo(() => createRoomsApi(apiFetch), [apiFetch]);
  const presenceApi = useMemo(() => createPresenceApi(apiFetch), [apiFetch]);
  const mySeats = useMySeats(apiFetch, seatsApi);
  const myPresence = useMyPresence(presenceApi);
  const rooms = useRooms(roomsApi);
  const { setRoom } = useShownRoom();

  const picked = pickShownRoomId({
    stored: null,
    firstRoomId: resolveFirstRoomId({
      ready:
        mySeats.status === "ready" && myPresence.status !== "loading" && rooms.status === "ready",
      presence: myPresence.data,
      seatRoomCodes: mySeats.status === "ready" ? mySeats.seats.map((s) => s.roomCode) : [],
      offered: rooms.status === "ready" ? offeredRooms(rooms.rooms) : [],
    }),
  });

  useEffect(() => {
    if (picked !== null) setRoom(picked);
  }, [picked, setRoom]);
  return null;
}
