"use client";

import { useMemo, useState } from "react";
import { canImportRooms } from "@/lib/rooms/import";
import type { RoomDto } from "@/lib/rooms/types";
import { atLeastTier } from "@/lib/tier";
import { useApiFetch } from "../auth/api-fetch-context";
import { useSession } from "../session";
import { apiErrorMessage } from "../copy/api";
import { roomsCopy } from "../copy/rooms";
import { ImportRoomsDialog } from "./ImportRoomsDialog";
import { DeleteRoomDialog } from "./DeleteRoomDialog";
import { DisableRoomDialog } from "./DisableRoomDialog";
import { RoomFormDialog } from "./RoomFormDialog";
import { RoomsView } from "./RoomsView";
import { createRoomImportApi } from "./room-import-api";
import { summaryNotice } from "./room-import-state";
import { createRoomsApi } from "./rooms-api";
import { useRooms } from "./useRooms";

type Dialog =
  | { kind: "none" }
  | { kind: "form"; room: RoomDto | null }
  | { kind: "delete"; room: RoomDto }
  | { kind: "disable"; room: RoomDto };

/** Rooms page: loads rooms, offers create/edit/delete to Admins. Renders only below `AuthGate`. */
export function RoomsPage() {
  const apiFetch = useApiFetch();
  const api = useMemo(() => createRoomsApi(apiFetch), [apiFetch]);
  const importApi = useMemo(() => createRoomImportApi(apiFetch), [apiFetch]);
  const session = useSession();
  const canManage = session ? atLeastTier(session.tier, "admin") : false;
  const { status, rooms, errorCode, reload } = useRooms(api);
  const [dialog, setDialog] = useState<Dialog>({ kind: "none" });
  const [enablingId, setEnablingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const close = () => setDialog({ kind: "none" });
  const done = () => {
    close();
    void reload();
  };

  async function enable(room: RoomDto) {
    setActionError(null);
    setEnablingId(room.id);
    const r = await api.enable(room.id);
    setEnablingId(null);
    if (r.ok || r.code === "not_found") return void reload();
    setActionError(r.code === "internal" ? roomsCopy.enableError : apiErrorMessage(r.code));
  }

  return (
    <>
      <RoomsView
        status={status}
        rooms={rooms}
        errorCode={errorCode}
        canManage={canManage}
        onRetry={() => void reload()}
        onNew={() => setDialog({ kind: "form", room: null })}
        onEdit={(room) => setDialog({ kind: "form", room })}
        onDelete={(room) => setDialog({ kind: "delete", room })}
        onDisable={(room) => setDialog({ kind: "disable", room })}
        onEnable={(room) => void enable(room)}
        enablingId={enablingId}
        actionError={actionError}
        onImport={
          session && canImportRooms(session.tier)
            ? () => {
                setNotice(null);
                setImporting(true);
              }
            : undefined
        }
        notice={notice}
      />
      <ImportRoomsDialog
        open={importing}
        api={importApi}
        onClose={() => setImporting(false)}
        onDone={(report) => {
          setNotice(summaryNotice(report));
          void reload();
        }}
      />
      <RoomFormDialog
        open={dialog.kind === "form"}
        room={dialog.kind === "form" ? dialog.room : null}
        api={api}
        onClose={close}
        onDone={done}
      />
      <DisableRoomDialog
        room={dialog.kind === "disable" ? dialog.room : null}
        api={api}
        onClose={close}
        onDone={done}
      />
      <DeleteRoomDialog
        room={dialog.kind === "delete" ? dialog.room : null}
        api={api}
        onClose={close}
        onDone={done}
      />
    </>
  );
}
