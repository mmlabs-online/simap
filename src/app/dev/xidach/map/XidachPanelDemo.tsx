"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { MapView } from "@/lib/sprites/map-view";
import { XIDACH_LARGE_KEY } from "@/lib/sprites/xidach";
import type { MusicStateDto } from "@/lib/music/types";
import { AppShellView } from "@/ui";
import { ApiFetchProvider } from "@/ui/auth/api-fetch-context";
import { CHECKIN_MAP, CheckinView } from "@/ui/checkin/CheckinView";
import { XidachTableList } from "@/ui/checkin/XidachTableList";
import { LoungeQueueButton } from "@/ui/music/LoungePanel";
import { VolumeControl } from "@/ui/music/VolumeControl";
import { RoomMapSection } from "@/ui/roomlayout/RoomMapSection";
import { useIsDesktop } from "@/ui/useIsDesktop";
import type { XidachApi } from "@/ui/xidach/table-api";
import { useRoomXidach } from "@/ui/xidach/useRoomXidach";
import { useXidach } from "@/ui/xidach/useXidach";
import * as fx from "@/ui/xidach/xidach-fixtures";
import { XidachHost } from "@/ui/xidach/XidachHost";
import { DemoMuteChat } from "../../chat-mute/ChatMuteDemo";
import { DEMO_FIXTURE_MARKER } from "../../roommap/fixture";
import { demoApi, useDemoQuick } from "../sheets/SheetsDemo";

const ROOM = fx.FIXTURE_ROOM_ID;
const ROOM_NAME = "Demo room";
const FIELD_NAME = "Message";
const noApi = () => Promise.resolve(new Response(null, { status: 404 }));
const VIEW: MapView = {
  layout: {
    w: 11,
    h: 9,
    floors: [{ sprite: "floor.wood", x: 0, y: 0, w: 11, h: 9 }],
    seats: [],
    fixtures: [{ id: "set", sprite: XIDACH_LARGE_KEY, x: 2, y: 2, rotation: 0 }],
  },
  seatViews: {},
  seatDevices: {},
  items: [],
  unplaced: [],
  truncated: false,
  saved: true,
  empty: false,
  version: 1,
};
const LOUNGE = { source: "lounge", queue: [] } as unknown as MusicStateDto;
const WRITES = ["open", "bet", "cancel", "deal", "draw", "stand"] as const;

interface Write {
  (...args: unknown[]): Promise<unknown>;
}

/** The made-up server, with each write answered `ms` late. */
function slowApi(api: XidachApi, ms: number): XidachApi {
  if (!(ms > 0)) return api;
  const slow = { ...api } as unknown as Record<string, Write>;
  for (const name of WRITES) {
    const write = api[name] as unknown as Write;
    slow[name] = (...args) =>
      write(...args).then((r) => new Promise((done) => setTimeout(() => done(r), ms)));
  }
  return slow as unknown as XidachApi;
}

function Chat({ lines, onSend }: { lines: string[]; onSend: (line: string) => void }) {
  const [draft, setDraft] = useState("");
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 rounded-xl border border-border bg-surface p-2 lg:h-full">
      <ul data-demo-chat="" className="min-h-0 flex-1 overflow-y-auto text-body max-lg:h-40">
        {lines.map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ul>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (draft === "") return;
          onSend(draft);
          setDraft("");
        }}
      >
        <input
          aria-label={FIELD_NAME}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          className="min-h-control w-full rounded-lg border border-border bg-surface px-3 text-body"
        />
      </form>
    </div>
  );
}

function Demo({ query: q }: { query: Record<string, string | undefined> }) {
  const state = q.state ?? "play";
  const signalRef = useRef(() => {});
  const demo = useMemo(() => demoApi(state, () => signalRef.current()), [state]);
  const api = useMemo(() => slowApi(demo.api, Number(q.slow ?? 0)), [demo, q.slow]);
  const room = useRoomXidach(api, ROOM, { active: true, live: true });
  const desktop = useIsDesktop();
  const [mapSlot, setMapSlot] = useState<HTMLDivElement | null>(null);
  const [columnSlot, setColumnSlot] = useState<HTMLDivElement | null>(null);
  const panelIn = desktop === true ? (mapSlot ?? columnSlot) : null;
  const xidach = useXidach(api, {
    roomId: ROOM,
    superAdmin: false,
    live: true,
    room: room.snapshot,
    near: true,
    panel: panelIn !== null,
    refreshRoom: room.refresh,
  });
  signalRef.current = () => {
    room.refresh();
    xidach.refresh();
  };
  useEffect(() => {
    const w = window as unknown as Record<string, () => void>;
    for (const name of ["join", "start", "turn"] as const) {
      w[`xidach${name[0]!.toUpperCase()}${name.slice(1)}`] = () => {
        demo[name]();
        signalRef.current();
      };
    }
  }, [demo]);
  // Open a waiting round, or the bet sheet, once.
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (done || !/^(waiting|bet|flow)/.test(state)) return;
    const go = state.startsWith("waiting") ? xidach.chip?.press : xidach.button && xidach.press;
    if (!go) return;
    setDone(true);
    go();
  });
  const [volume, setVolume] = useState(50);
  const [lines, setLines] = useState(() =>
    Array.from({ length: 30 }, (_, i) => `Message ${i + 1}`),
  );
  const addLine = (line: string) => setLines((all) => [...all, line]);
  const quick = useDemoQuick(addLine);

  return (
    <CheckinView
      state={{
        kind: "room",
        map: (
          <RoomMapSection
            state={
              q.map === "loading"
                ? { status: "loading", view: null, errorCode: null }
                : { status: "ready", view: VIEW, errorCode: null }
            }
            onRetry={() => {}}
            onSelect={() => {}}
            fitKey={ROOM}
            {...CHECKIN_MAP}
            fill
            presenceView={{
              roomId: ROOM,
              presence: {},
              openTags: [],
              onOpenTag: () => {},
              busy: false,
              focusSeat: null,
              xidach: { button: xidach.button, onPress: xidach.press, snapshot: room.snapshot },
            }}
            panelSlot={<div ref={setMapSlot} />}
            topRight={
              <>
                <XidachTableList snapshot={room.snapshot} roomId={ROOM} />
                <VolumeControl
                  volume={volume}
                  view="on"
                  onVolume={setVolume}
                  onToggleMute={() => setVolume((v) => (v > 0 ? 0 : 50))}
                />
                {q.music === "1" && <LoungeQueueButton state={LOUNGE} onOpen={() => {}} />}
              </>
            }
          />
        ),
      }}
      switcher={<p className="text-subtitle text-text-primary">{ROOM_NAME}</p>}
      panelSlot={<div ref={setColumnSlot} />}
      sidePanel={
        <>
          {q.chat === "mute" ? (
            <div className="flex min-h-0 flex-1 flex-col rounded-xl border border-border bg-surface p-2">
              <DemoMuteChat
                query={{
                  state: q.mute ?? "vote",
                  count: q.count ?? "2",
                  declines: q.declines,
                  left: q.left,
                  long: q.long,
                  admin: q.admin,
                  two: q.two,
                  refuse: q.refuse,
                  outcome: q.outcome,
                }}
              />
            </div>
          ) : (
            <Chat lines={lines} onSend={addLine} />
          )}
          <XidachHost xidach={xidach} panelIn={panelIn} quick={quick} />
        </>
      }
    />
  );
}

/**
 * Dev-only (`?panel=1`): the check-in page round the panel, with the real shell, map and controls, a chat and a
 * made-up server (SIM-306). `state` as on `/dev/xidach/sheets` (default `play`), `slow=ms` answers each write late,
 * `music=1` adds the queue button, `map=loading`, `chat=mute` shows the mute demo chat with a vote open; `mute` is
 * that chat's `state`, and `count`, `declines`, `left`, `long`, `admin`, `two`, `refuse` and `outcome` are passed on to it.
 */
export function XidachPanelDemo({ query }: { query: Record<string, string | undefined> }) {
  return (
    <div data-demo-fixture={DEMO_FIXTURE_MARKER} className="contents">
      <AppShellView
        session={{ tier: "user", email: "demo@example.invalid", orgName: "Demo" }}
        pathname="/checkin"
        actions={{}}
      >
        <ApiFetchProvider value={noApi}>
          <Demo key={query.state ?? "play"} query={query} />
        </ApiFetchProvider>
      </AppShellView>
    </div>
  );
}
