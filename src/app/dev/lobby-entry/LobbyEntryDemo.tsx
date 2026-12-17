"use client";

import { useMemo, useState } from "react";
import { draftFromLayout } from "@/lib/layout-editor/draft";
import { lobbyNoDoor } from "@/lib/layout-editor/reachability";
import { registrySpecs } from "@/lib/sprites/item-spec";
import { CheckinButton } from "@/ui/checkin/CheckinButton";
import { CheckinWelcome } from "@/ui/checkin/CheckinWelcome";
import { RequestSeatCard } from "@/ui/checkin/RequestSeatCard";
import { DashboardView } from "@/ui/dashboard/DashboardView";
import { RoomPickerOptions } from "@/ui/RoomSwitcher";
import { EditorWarnings } from "@/ui/roomlayout/EditorWarnings";
import { RoomFormDialog } from "@/ui/rooms/RoomFormDialog";
import { SessionProvider } from "@/ui/session";
import { DEMO_FIXTURE_MARKER } from "../roommap/fixture";
import {
  DEMO_DASHBOARD,
  DEMO_ROOMS,
  LOBBY_ROOM,
  OTHER_LOBBY,
  REFUSING_ROOMS_API,
  SEAT_ROOM,
} from "./lobby-entry-fixture";

type Panel = "request" | "welcome" | "buttons" | "switcher" | "edit" | "editor" | "dashboard";
const PANELS: readonly Panel[] = [
  "request",
  "welcome",
  "buttons",
  "switcher",
  "edit",
  "editor",
  "dashboard",
];

const noop = () => {};
const character = <span className="text-4xl">{"🙂"}</span>;
const requestRooms = DEMO_ROOMS.map((r) => ({
  id: r.id,
  code: r.code,
  name: r.name,
  lobby: r.lobby,
}));
const welcomeRows = [
  { roomId: SEAT_ROOM.id, code: SEAT_ROOM.code, name: SEAT_ROOM.name, seatCode: "A1-03" },
  { roomId: LOBBY_ROOM.id, code: LOBBY_ROOM.code, name: LOBBY_ROOM.name, seatCode: null },
  { roomId: OTHER_LOBBY.id, code: OTHER_LOBBY.code, name: OTHER_LOBBY.name, seatCode: null },
];

/**
 * Dev-only lobby entry points (SIM-229.2, PRE-16): the real request-a-seat card, welcome card, Check in / Move here
 * buttons, room switcher list, room edit dialog, editor warning and Dashboard on fixture data. One panel at a time,
 * because the edit dialog is modal. No API.
 */
export function LobbyEntryDemo() {
  const [panel, setPanel] = useState<Panel>("request");
  const [lobbySelected, setLobbySelected] = useState(true);
  const [welcomeCode, setWelcomeCode] = useState<string | null>(LOBBY_ROOM.code);
  const emptyDraft = useMemo(
    () => draftFromLayout({ w: 7, h: 5, floors: [], seats: [], fixtures: [] }, []),
    [],
  );
  const noDoor = lobbyNoDoor(emptyDraft, registrySpecs);
  return (
    <main className="space-y-4 p-4" data-demo-fixture={DEMO_FIXTURE_MARKER}>
      <div className="flex flex-wrap items-center gap-2 font-mono text-sm">
        {PANELS.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={panel === p}
            className="rounded border px-2 py-1 aria-pressed:bg-slate-200"
            onClick={() => setPanel(p)}
          >
            {p}
          </button>
        ))}
      </div>
      {panel === "request" && (
        <RequestSeatCard
          name="Minh"
          character={character}
          rooms={requestRooms}
          selectedCode={lobbySelected ? LOBBY_ROOM.code : SEAT_ROOM.code}
          pending={[]}
          onSelect={(code) => setLobbySelected(code === LOBBY_ROOM.code)}
          onChoose={noop}
          onCheckInLobby={noop}
          busy={false}
          errorCode={null}
        />
      )}
      {panel === "welcome" && (
        <CheckinWelcome
          name="Minh"
          character={character}
          rooms={welcomeRows}
          selectedCode={welcomeCode}
          busy={false}
          errorCode={null}
          onSelect={setWelcomeCode}
          onCheckIn={noop}
        />
      )}
      {panel === "buttons" && (
        <div className="flex flex-col items-start gap-4">
          <p className="font-mono text-sm">{"In a lobby, not checked in"}</p>
          <CheckinButton
            action={{ kind: "checkin", roomId: LOBBY_ROOM.id }}
            busy={false}
            errorCode={null}
            onPress={noop}
          />
          <p className="font-mono text-sm">{"Checked in to a lobby, in a seat room"}</p>
          <CheckinButton
            action={{ kind: "move", roomId: SEAT_ROOM.id, name: SEAT_ROOM.name }}
            busy={false}
            errorCode={null}
            onPress={noop}
          />
          <p className="font-mono text-sm">{"Checked in here"}</p>
          <CheckinButton
            action={{ kind: "checkout" }}
            busy={false}
            errorCode={null}
            onPress={noop}
          />
        </div>
      )}
      {panel === "switcher" && (
        <div className="relative h-80 max-w-sm">
          <RoomPickerOptions rooms={DEMO_ROOMS} active={2} listId="demo-list" current="A1" />
        </div>
      )}
      {panel === "edit" && (
        <RoomFormDialog
          open
          room={SEAT_ROOM}
          api={REFUSING_ROOMS_API}
          canMarkLobby
          onClose={() => setPanel("request")}
          onDone={() => setPanel("request")}
        />
      )}
      {panel === "editor" && (
        <div className="max-w-xl">
          <EditorWarnings noDoor={false} unreachable={[]} noDoorLobby={noDoor} />
        </div>
      )}
      {panel === "dashboard" && (
        <SessionProvider value={{ tier: "admin", email: "demo@example.invalid" }}>
          <DashboardView status="ready" data={DEMO_DASHBOARD} errorCode={null} onRetry={noop} />
        </SessionProvider>
      )}
    </main>
  );
}
