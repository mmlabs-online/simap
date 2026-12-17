"use client";

import { useMemo, useState } from "react";
import { pendingRequestLines, requestCardDefault } from "@/lib/request-card";
import type { RoomDto } from "@/lib/rooms/types";
import { useApiFetch } from "../auth/api-fetch-context";
import { checkinPopupCopy } from "../copy/checkin-popup";
import { LookPreview } from "../portal/LookPreview";
import { createRequestsApi } from "../requests/requests-api";
import { useMyRequests } from "../requests/useMyRequests";
import { useAtlas } from "../roomlayout/useAtlas";
import { RequestSeatCard } from "./RequestSeatCard";
import { useMyCharacter } from "./useMyCharacter";

/**
 * The Request-a-seat card with its data (PRE-02, D109). Mounted only for a member with no seat, so the name, look and
 * request reads happen only for them. `rooms` are the open rooms by code (`requestCardRooms`).
 */
export function RequestSeatCardContainer({
  rooms,
  requested,
  onChoose,
  lobbyCheckIn,
}: {
  rooms: readonly RoomDto[];
  requested: string | null;
  onChoose: (code: string) => void;
  lobbyCheckIn: {
    busy: boolean;
    errorCode: string | null;
    onCheckIn: (roomId: string, code: string) => void;
  };
}) {
  const apiFetch = useApiFetch();
  const me = useMyCharacter(apiFetch, true);
  const { atlas } = useAtlas();
  const requestsApi = useMemo(() => createRequestsApi(apiFetch), [apiFetch]);
  const myRequests = useMyRequests(requestsApi);
  const [picked, setPicked] = useState<string | null>(null);
  const selectedCode =
    picked !== null && rooms.some((r) => r.code === picked)
      ? picked
      : requestCardDefault(rooms, requested);

  return (
    <RequestSeatCard
      name={me.name}
      character={
        me.character ? (
          <LookPreview
            atlas={atlas}
            character={me.character}
            view="front"
            scale={2}
            label={checkinPopupCopy.characterLabel}
          />
        ) : null
      }
      rooms={rooms}
      selectedCode={selectedCode}
      pending={pendingRequestLines(myRequests.status === "ready" ? myRequests.items : [], rooms)}
      onSelect={setPicked}
      onChoose={onChoose}
      onCheckInLobby={lobbyCheckIn.onCheckIn}
      busy={lobbyCheckIn.busy}
      errorCode={lobbyCheckIn.errorCode}
    />
  );
}
