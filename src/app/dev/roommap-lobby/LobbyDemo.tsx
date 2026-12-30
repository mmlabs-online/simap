"use client";

import { useMemo, useRef, useState } from "react";
import type { Zoom } from "@/lib/sprites/layout";
import type { MoveHandle } from "@/lib/sprites/move-input";
import { ApiFetchProvider } from "@/ui/auth/api-fetch-context";
import { RoomMap } from "@/ui/roomlayout";
import { DEMO_FIXTURE_MARKER } from "../roommap/fixture";
import {
  LOBBY_LAYOUT,
  LOBBY_NAMES,
  POCKET_LOBBY_LAYOUT,
  lobbyIds,
  pocketMemberId,
} from "./lobby-fixture";

/**
 * Dev-only lobby map (SIM-229.3, PRE-16): the real map with seatless members at their spawn tiles, one chat bubble
 * and one emote, three members standing away from the door, pets on the first four. "Check in" adds a member (a walk-in),
 * "Check out" removes the first one (a walk-out from where it stands), "Check out the newest" removes the last one
 * (a walk-out from its spawn, SIM-248.1). "Wave" sends every member a new wave (SIM-249). "Pocketed door" shows one own member, movable by click, in a lobby whose
 * first door entry is closed off (BUG-044). Fixture data, no API.
 */
// SIM-248: members 1-4 wear a pet (the second a Butterfly), by index; the fifth has none.
const PETS = ["pet.cat_orange", "pet.butterfly", "pet.shiba", "pet.cat_orange"];
// The map reads uploaded wardrobe art through `apiFetch`; the demo has no API and no uploaded art.
const noApi = () => Promise.resolve(new Response(null, { status: 404 }));

export function LobbyDemo() {
  // SIM-248.1: ordered so the first newcomer spawns at the lower door tile, where its pet rests beside it and not under
  // its name label (the three members already inside have set positions, so their spawn tiles do not matter).
  const ids = useMemo(() => {
    const a = lobbyIds();
    return [a[0], a[2], a[4], a[1], a[3]];
  }, []);
  const [zoom, setZoom] = useState<Zoom>(2);
  const [count, setCount] = useState(3);
  const [gone, setGone] = useState(0);
  const [pocket, setPocket] = useState(false);
  const me = useMemo(() => pocketMemberId(), []);
  const [wave, setWave] = useState<{ seq: number; startedAt: number } | null>(null);
  const handle = useRef<MoveHandle | null>(null);
  // Until the first press only the first member has a wave.
  const emoteOf = (first: boolean) =>
    wave
      ? { emote: { emote: "wave" as const, ...wave } }
      : first
        ? { emote: { emote: "wave" as const, seq: 1, startedAt: Date.now() } }
        : {};
  const members = ids.slice(gone, count).map((id) => ({
    memberId: id,
    name: LOBBY_NAMES[ids.indexOf(id)],
    who: { seed: id, look: null, ...(PETS[ids.indexOf(id)] ? { pet: PETS[ids.indexOf(id)] } : {}) },
    status: null,
    ...(id === ids[1] ? { bubble: { text: "Chào buổi sáng!", image: false } } : {}),
    ...emoteOf(id === ids[0]),
  }));
  const own = {
    memberId: me,
    name: LOBBY_NAMES[0],
    who: { seed: me, look: null },
    status: null,
    ...emoteOf(false),
  };
  return (
    <main className="space-y-3 p-4" data-demo-fixture={DEMO_FIXTURE_MARKER}>
      <div className="flex flex-wrap items-center gap-3 font-mono text-sm">
        {[1, 2].map((z) => (
          <button
            key={z}
            type="button"
            aria-pressed={zoom === z}
            className="rounded border px-2 py-1 aria-pressed:bg-slate-200"
            onClick={() => setZoom(z)}
          >
            {z}x
          </button>
        ))}
        <button
          type="button"
          className="rounded border px-2 py-1"
          disabled={pocket || count >= ids.length}
          onClick={() => setCount((c) => c + 1)}
        >
          {"Check in one more"}
        </button>
        <button
          type="button"
          className="rounded border px-2 py-1"
          disabled={pocket || gone >= count}
          onClick={() => setGone((g) => g + 1)}
        >
          {"Check out"}
        </button>
        <button
          type="button"
          className="rounded border px-2 py-1"
          disabled={pocket || count <= gone}
          onClick={() => setCount((c) => c - 1)}
        >
          {"Check out the newest"}
        </button>
        <button
          type="button"
          className="rounded border px-2 py-1"
          onClick={() => setWave((w) => ({ seq: (w?.seq ?? 1) + 1, startedAt: Date.now() }))}
        >
          {"Wave"}
        </button>
        <button
          type="button"
          aria-pressed={pocket}
          className="rounded border px-2 py-1 aria-pressed:bg-slate-200"
          onClick={() => setPocket((p) => !p)}
        >
          {"Pocketed door"}
        </button>
      </div>
      <ApiFetchProvider value={noApi}>
        <RoomMap
          key={pocket ? "pocket" : "lounge"}
          layout={pocket ? POCKET_LOBBY_LAYOUT : LOBBY_LAYOUT}
          seatViews={{}}
          items={[]}
          zoom={zoom}
          presenceView={{
            roomId: "lobby-demo",
            presence: {},
            openTags: [],
            onOpenTag: () => {},
            busy: false,
            focusSeat: null,
            lobby: pocket ? [own] : members,
            // Two members stand on open floor away from the door and the canvas edge, one of them below the sofa (a blocked
            // north tile, so its pet rests beside it and not under the name label). The third sits on the sofa, facing the
            // viewer, so it shows the seated wave (SIM-249).
            // The fourth and fifth sit on the top tiles of the vertical sofas, facing east and west (SIM-252, BUG-045).
            // Later check-ins are at their spawn tiles.
            positions: pocket
              ? {}
              : {
                  [ids[0]]: { x: 6, y: 5, sit: false },
                  [ids[1]]: { x: 3, y: 3, sit: false },
                  [ids[2]]: { x: 7, y: 4, sit: true },
                  [ids[3]]: { x: 5, y: 5, sit: true },
                  [ids[4]]: { x: 8, y: 5, sit: true },
                },
            ...(pocket
              ? { move: { ownSeatId: null, ownMemberId: me, onAwayChange: () => {}, handle } }
              : {}),
          }}
        />
      </ApiFetchProvider>
    </main>
  );
}
