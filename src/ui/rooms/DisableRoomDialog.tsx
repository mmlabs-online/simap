"use client";

import { useCallback, useEffect, useState } from "react";
import type { DisableImpact, RoomDto } from "@/lib/rooms/types";
import { apiErrorMessage } from "../copy/api";
import { roomsCopy } from "../copy/rooms";
import { EntityFormDialog } from "../EntityFormDialog";
import { disableImpactLines } from "./disable-flow";
import type { RoomsApi } from "./rooms-api";

/** Shows what disabling a room releases, then disables it on Confirm (ROO-03). */
export function DisableRoomDialog({
  room,
  api,
  onClose,
  onDone,
}: {
  room: RoomDto | null;
  api: RoomsApi;
  onClose: () => void;
  onDone: () => void;
}) {
  if (!room) return null;
  return <DisableInner key={room.id} room={room} api={api} onClose={onClose} onDone={onDone} />;
}

function DisableInner({
  room,
  api,
  onClose,
  onDone,
}: {
  room: RoomDto;
  api: RoomsApi;
  onClose: () => void;
  onDone: () => void;
}) {
  const [impact, setImpact] = useState<DisableImpact | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadImpact = useCallback(async () => {
    const r = await api.disableImpact(room.id);
    if (r.ok) return setImpact(r.value);
    if (r.code === "not_found") return onDone();
    setError(apiErrorMessage(r.code));
  }, [api, room.id, onDone]);

  useEffect(() => {
    void loadImpact();
  }, [loadImpact]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!impact) return;
    setError(null);
    setSubmitting(true);
    const r = await api.disable(room.id);
    setSubmitting(false);
    if (r.ok || r.code === "not_found") return onDone();
    setError(apiErrorMessage(r.code));
  }

  return (
    <EntityFormDialog
      open
      title={roomsCopy.disableTitle}
      submitLabel={roomsCopy.disableSubmit}
      submitting={submitting || !impact}
      error={error}
      onClose={onClose}
      onSubmit={submit}
    >
      {impact && (
        <div className="text-label text-text-primary">
          <p>{roomsCopy.disableBody(room.code)}</p>
          <p className="mt-2">{roomsCopy.disableIntro}</p>
          <ul className="list-disc pl-5 mt-1">
            {disableImpactLines(impact).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      )}
    </EntityFormDialog>
  );
}
